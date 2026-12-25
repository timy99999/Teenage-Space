import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import * as webpush from 'web-push';
import { nextSendTime } from '../common/quiet-hours';
import { SupabaseService } from '../supabase/supabase.service';
import { PushPayload, submissionMessage } from './messages';
import { PushSettingsDto, SubscribeDto } from './push.dto';

export type PushKind = 'deadlines' | 'events' | 'recommendations' | 'submissions' | 'habits' | 'tasks' | 'reports';

export interface QueueItem {
  user_id: string;
  kind: PushKind;
  payload: PushPayload;
  dedupe_key: string;
  fire_at?: string;
  expires_at: string;
}

interface QueueRow extends QueueItem {
  id: string;
  attempts: number;
}

interface Device {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

type Outcome = 'sent' | 'gone' | 'failed';

const MAX_DEVICES = 10;
const MAX_ATTEMPTS = 3;
// With MAX_DEVICES this keeps the device query within PostgREST's 1000-row page.
const BATCH = 100;
const PARALLEL = 10;
const RETRY_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 30 * DAY_MS;
const DEFAULT_SETTINGS = { deadlines: true, events: true, recommendations: true, submissions: true };

/** Devices, settings and delivery of web push. What to notify about and when is
 *  push-planner.service.ts; both go through push_queue. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly vapid: { subject: string; publicKey: string; privateKey: string } | null;
  private running = false;

  constructor(
    private readonly supabase: SupabaseService,
    config: ConfigService
  ) {
    const publicKey = config.get<string>('VAPID_PUBLIC_KEY')?.trim();
    const privateKey = config.get<string>('VAPID_PRIVATE_KEY')?.trim();
    this.vapid = publicKey && privateKey ? { subject: 'https://teenagespace.com', publicKey, privateKey } : null;
    if (!this.vapid) this.logger.warn('VAPID keys are not set: push notifications are off');
  }

  /** False until the keys are configured; the site hides the whole block then. */
  get available(): boolean {
    return this.vapid !== null;
  }

  async status(userId: string) {
    if (!this.vapid) return { available: false as const };
    const { data, error } = await this.supabase.client
      .from('push_settings')
      .select('deadlines, events, recommendations, submissions')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return { available: true as const, publicKey: this.vapid.publicKey, settings: data ?? DEFAULT_SETTINGS };
  }

  async updateSettings(userId: string, dto: PushSettingsDto & { reports?: boolean }): Promise<void> {
    const patch = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    const { error } = await this.supabase.client.from('push_settings').upsert({ user_id: userId, ...patch });
    if (error) throw error;
  }

  /** Remembers the device. Called again on later visits, which must stay silent; a device
   *  new to this account gets a notification at once, as proof that it works. */
  async subscribe(userId: string, dto: SubscribeDto): Promise<void> {
    const { data: known, error: findError } = await this.supabase.client
      .from('push_subscriptions')
      .select('user_id')
      .eq('endpoint', dto.endpoint)
      .maybeSingle();
    if (findError) throw findError;

    const { data, error } = await this.supabase.client
      .from('push_subscriptions')
      .upsert(
        { user_id: userId, endpoint: dto.endpoint, p256dh: dto.keys.p256dh, auth: dto.keys.auth },
        { onConflict: 'endpoint' }
      )
      .select('id, user_id, endpoint, p256dh, auth')
      .single();
    if (error) throw error;
    if (known?.user_id === userId) return;

    await this.dropOldDevices(userId);
    const welcome = { title: 'Уведомления включены', body: 'Напомним о дедлайнах и мероприятиях', url: '/profile' };
    await this.deliver(data as Device, welcome, DAY_MS);
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    const { error } = await this.supabase.client
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('user_id', userId);
    if (error) throw error;
  }

  async enqueue(items: QueueItem[]): Promise<void> {
    for (let i = 0; i < items.length; i += 500) {
      const { error } = await this.supabase.client
        .from('push_queue')
        .upsert(items.slice(i, i + 500), { onConflict: 'dedupe_key', ignoreDuplicates: true });
      if (error) throw error;
    }
  }

  /** Never throws: a notification must not undo or fail the admin's decision. */
  async submissionDecided(submission: { id: string; user_id: string; title: string }, publishedEventId: string | null) {
    if (!this.vapid) return;
    try {
      const fireAt = nextSendTime();
      await this.enqueue([
        {
          user_id: submission.user_id,
          kind: 'submissions',
          payload: submissionMessage(submission.title, publishedEventId),
          dedupe_key: `submission:${submission.id}:${publishedEventId ? 'approved' : 'rejected'}`,
          fire_at: fireAt.toISOString(),
          expires_at: new Date(fireAt.getTime() + 3 * DAY_MS).toISOString()
        }
      ]);
    } catch (err) {
      this.logger.error(`Could not queue the decision on submission ${submission.id}`, err);
    }
  }

  @Cron('* * * * *')
  async run() {
    if (this.running || !this.vapid) return;
    this.running = true;
    try {
      while ((await this.sendBatch()) === BATCH);
    } catch (err) {
      this.logger.error('Push delivery failed', err);
    } finally {
      this.running = false;
    }
  }

  @Cron('20 18 * * *') // 00:20 in Asia/Bishkek
  async cleanUp() {
    const { error } = await this.supabase.client
      .from('push_queue')
      .delete()
      .lt('expires_at', new Date(Date.now() - KEEP_MS).toISOString());
    if (error) this.logger.error('Push queue cleanup failed', error);
  }

  private async sendBatch(): Promise<number> {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase.client
      .from('push_queue')
      .select('id, user_id, kind, payload, dedupe_key, expires_at, attempts')
      .is('sent_at', null)
      .lt('attempts', MAX_ATTEMPTS)
      .lte('fire_at', now)
      .gt('expires_at', now)
      .order('fire_at')
      .limit(BATCH);
    if (error) throw error;
    const rows = (data ?? []) as QueueRow[];
    if (!rows.length) return 0;

    // Looked up now rather than when queued, so that opting out covers waiting messages.
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    const [recipients, devices] = await Promise.all([
      this.supabase.client
        .from('push_recipients')
        .select('user_id, deadlines, events, recommendations, submissions, habits, tasks, reports')
        .in('user_id', userIds),
      this.supabase.client.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', userIds)
    ]);
    if (recipients.error) throw recipients.error;
    if (devices.error) throw devices.error;
    const settings = new Map((recipients.data ?? []).map((r) => [r.user_id as string, r as Record<PushKind, boolean>]));

    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map((row) => {
          const wanted = settings.get(row.user_id)?.[row.kind] === true;
          return this.sendRow(
            row,
            wanted ? ((devices.data ?? []) as Device[]).filter((d) => d.user_id === row.user_id) : []
          );
        })
      );
    }
    return rows.length;
  }

  private async sendRow(row: QueueRow, devices: Device[]): Promise<void> {
    // Claimed before sending: during a deploy two servers run at once, and a lost
    // notification is better than a repeated one.
    const { data: claimed, error } = await this.supabase.client
      .from('push_queue')
      .update({ sent_at: new Date().toISOString(), attempts: row.attempts + 1 })
      .eq('id', row.id)
      .is('sent_at', null)
      .select('id');
    if (error) throw error;
    if (!claimed?.length || !devices.length) return;

    const ttl = new Date(row.expires_at).getTime() - Date.now();
    const outcomes = await Promise.all(devices.map((d) => this.deliver(d, row.payload, ttl)));
    if (outcomes.includes('sent') || !outcomes.includes('failed')) return;

    const { error: retryError } = await this.supabase.client
      .from('push_queue')
      .update({
        sent_at: null,
        fire_at: new Date(Date.now() + RETRY_MS).toISOString(),
        last_error: 'no device accepted it'
      })
      .eq('id', row.id);
    if (retryError) throw retryError;
  }

  private async deliver(device: Device, payload: PushPayload, ttlMs: number): Promise<Outcome> {
    if (!this.vapid) return 'failed';
    try {
      await webpush.sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify(payload),
        { vapidDetails: this.vapid, TTL: Math.max(60, Math.floor(ttlMs / 1000)), urgency: 'high', timeout: 10_000 }
      );
      return 'sent';
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // The app was removed or notifications were turned off on the device.
      if (status === 404 || status === 410) {
        await this.supabase.client.from('push_subscriptions').delete().eq('id', device.id);
        return 'gone';
      }
      const reason = (err as { body?: string }).body || (err instanceof Error ? err.message : String(err));
      this.logger.warn(`Push to ${new URL(device.endpoint).hostname} failed: ${status ?? ''} ${reason.slice(0, 300)}`);
      return 'failed';
    }
  }

  private async dropOldDevices(userId: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('push_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(MAX_DEVICES, MAX_DEVICES + 99);
    if (error) throw error;
    if (!data?.length) return;
    const { error: deleteError } = await this.supabase.client
      .from('push_subscriptions')
      .delete()
      .in(
        'id',
        data.map((d) => d.id)
      );
    if (deleteError) throw deleteError;
  }
}
