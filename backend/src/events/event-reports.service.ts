import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { nextSendTime } from '../common/quiet-hours';
import { reportMessage } from '../push/messages';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';

/** Unanswered reports one event can have, so that nobody floods the page for admins. */
const MAX_OPEN_REPORTS = 50;
/** Each report notifies the admins, hence a limit per person as well. */
const MAX_OPEN_PER_USER = 10;
const RELEVANT_MS = 3 * 24 * 60 * 60 * 1000;

/** «Сообщить об ошибке» on an opened event: kept for the «Проверка» page, and admins with
 *  access to it are notified by push and by the bot. */
@Injectable()
export class EventReportsService {
  private readonly logger = new Logger(EventReportsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly push: PushService
  ) {}

  async create(eventId: string, message: string, userId: string) {
    const db = this.supabase.client;
    const [event, open, own] = await Promise.all([
      db.from('events').select('title').eq('id', eventId).eq('archived', false).maybeSingle(),
      db.from('event_reports').select('id', { count: 'exact', head: true }).eq('event_id', eventId),
      db.from('event_reports').select('id', { count: 'exact', head: true }).eq('user_id', userId)
    ]);
    const failed = event.error ?? open.error ?? own.error;
    if (failed) throw failed;
    if (!event.data) throw new NotFoundException('Мероприятие не найдено');
    if ((open.count ?? 0) >= MAX_OPEN_REPORTS) throw new BadRequestException('Об этой карточке уже много сообщений');
    if ((own.count ?? 0) >= MAX_OPEN_PER_USER) {
      throw new BadRequestException('Вы уже отправили много сообщений, сначала мы разберём их');
    }

    const { data, error } = await db
      .from('event_reports')
      .insert({ event_id: eventId, message, user_id: userId })
      .select('id')
      .single();
    if (error) throw error;
    await this.notifyAdmins(data.id as string, event.data.title as string, message);
  }

  /** Never throws: the report is saved already. */
  private async notifyAdmins(reportId: string, title: string, message: string) {
    try {
      const db = this.supabase.client;
      const admins = await db
        .from('profiles')
        .select('id')
        .eq('is_banned', false)
        .or('role.eq.super_admin,and(role.eq.admin,admin_perms->>checks.eq.true)');
      if (admins.error) throw admins.error;
      const ids = admins.data.map((a) => a.id as string);
      if (!ids.length) return;

      const [muted, chats] = await Promise.all([
        db.from('push_settings').select('user_id').in('user_id', ids).eq('reports', false),
        db.from('telegram_links').select('user_id, telegram_id').in('user_id', ids)
      ]);
      if (muted.error ?? chats.error) throw muted.error ?? chats.error;
      const off = new Set(muted.data!.map((s) => s.user_id as string));

      const fireAt = nextSendTime();
      const fire_at = fireAt.toISOString();
      const until = new Date(fireAt.getTime() + RELEVANT_MS).toISOString();
      if (this.push.available) {
        await this.push.enqueue(
          ids
            .filter((id) => !off.has(id))
            .map((id) => ({
              user_id: id,
              kind: 'reports',
              payload: reportMessage(title, message),
              dedupe_key: `report:${reportId}:${id}`,
              fire_at,
              expires_at: until
            }))
        );
      }
      const toBot = chats
        .data!.filter((c) => !off.has(c.user_id as string))
        .map((c) => ({
          chat_id: c.telegram_id,
          fire_at,
          kind: 'report',
          payload: { title, message, until },
          dedupe_key: `report:${reportId}:${c.telegram_id}`
        }));
      if (toBot.length) {
        const { error } = await db.from('bot_reminders').upsert(toBot, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        if (error) throw error;
      }
    } catch (err) {
      this.logger.error(`Could not notify admins of report ${reportId}`, err);
    }
  }
}
