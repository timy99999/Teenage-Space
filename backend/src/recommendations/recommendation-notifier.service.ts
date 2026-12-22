import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { EventRow, mapEvent } from '../common/mappers';
import { BISHKEK_UTC_OFFSET_MS, todayInBishkek } from '../common/bishkek';
import { ageFrom, matchEvent, RecommendationProfile } from './matcher';

// Time for an admin to fix a typo or add the themes before anyone is messaged.
const SETTLE_MS = 10 * 60 * 1000;
const EVENTS_PER_RUN = 20;
// Keeps the .in() filter well inside URL length limits.
const RECIPIENTS_PAGE = 200;
const QUIET_FROM_HOUR = 22;
const QUIET_UNTIL_HOUR = 9;

interface Recipient extends RecommendationProfile {
  chatId: number;
}

/** Now, or 09:00 Bishkek if it is currently night there. */
export function nextSendTime(now = Date.now()): Date {
  const local = new Date(now + BISHKEK_UTC_OFFSET_MS);
  const hour = local.getUTCHours();
  if (hour >= QUIET_UNTIL_HOUR && hour < QUIET_FROM_HOUR) return new Date(now);
  if (hour >= QUIET_FROM_HOUR) local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(QUIET_UNTIL_HOUR, 0, 0, 0);
  return new Date(local.getTime() - BISHKEK_UTC_OFFSET_MS);
}

/**
 * Queues a Telegram message from Барс for everyone a newly published event suits.
 *
 * Only decides *who* and *when*; delivery is the bot's (bot/bars/reminders.py), through
 * the same bot_reminders queue as plan reminders. Safe to re-run after a crash: rows
 * carry a unique dedupe_key, and an event is marked done only once its rows are in.
 */
@Injectable()
export class RecommendationNotifier {
  private readonly logger = new Logger(RecommendationNotifier.name);
  private running = false;

  constructor(private readonly supabase: SupabaseService) {}

  @Cron('*/5 * * * *')
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      await this.announceNewEvents();
    } catch (err) {
      this.logger.error('Recommendation fan-out failed', err);
    } finally {
      this.running = false;
    }
  }

  private async announceNewEvents() {
    const { data, error } = await this.supabase.client
      .from('events')
      .select('*')
      .is('recommended_at', null)
      .eq('archived', false)
      .eq('is_past', false)
      .lt('created_at', new Date(Date.now() - SETTLE_MS).toISOString())
      .order('created_at')
      .limit(EVENTS_PER_RUN);
    if (error) throw error;
    const events = ((data ?? []) as EventRow[]).map(mapEvent);
    if (!events.length) return;

    const today = todayInBishkek();
    const open = events.filter((e) => !e.deadlineDate || e.deadlineDate >= today);
    const fireAt = nextSendTime().toISOString();
    let queued = 0;

    if (open.length) {
      for await (const recipients of this.recipients()) {
        const rows = recipients.flatMap((person) =>
          open.flatMap((event) => {
            const match = matchEvent(event, person);
            if (!match) return [];
            return [
              {
                chat_id: person.chatId,
                fire_at: fireAt,
                kind: 'recommendation',
                payload: { event_id: event.id, title: event.title, matched: match.matched },
                dedupe_key: `recommendation:${event.id}:${person.chatId}`
              }
            ];
          })
        );
        if (!rows.length) continue;
        const { error: queueError } = await this.supabase.client
          .from('bot_reminders')
          .upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        if (queueError) throw queueError;
        queued += rows.length;
      }
    }

    const { error: markError } = await this.supabase.client
      .from('events')
      .update({ recommended_at: new Date().toISOString() })
      .in(
        'id',
        events.map((e) => e.id)
      );
    if (markError) throw markError;
    this.logger.log(`Announced ${events.length} event(s), queued ${queued} message(s)`);
  }

  /** People who linked Telegram, allowed notifications and picked interests, in pages. */
  private async *recipients(): AsyncGenerator<Recipient[]> {
    for (let from = 0; ; from += RECIPIENTS_PAGE) {
      const { data: links, error } = await this.supabase.client
        .from('telegram_links')
        .select('telegram_id, user_id')
        .order('telegram_id')
        .range(from, from + RECIPIENTS_PAGE - 1);
      if (error) throw error;
      if (!links?.length) return;

      const { data: profiles, error: profilesError } = await this.supabase.client
        .from('profiles')
        .select('id, birth_date, interests')
        .in(
          'id',
          links.map((l) => l.user_id)
        )
        .eq('notif_opt_in', true)
        .eq('is_banned', false)
        .neq('interests', '{}');
      if (profilesError) throw profilesError;

      const chatByUser = new Map(links.map((l) => [l.user_id as string, l.telegram_id as number]));
      yield (profiles ?? []).map((p) => ({
        chatId: chatByUser.get(p.id)!,
        interests: p.interests ?? [],
        age: ageFrom(p.birth_date)
      }));
      if (links.length < RECIPIENTS_PAGE) return;
    }
  }
}
