import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { todayInBishkek } from '../common/bishkek';
import { agendaMessage } from '../push/messages';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';
import { PlannerService } from './planner.service';

/** A restart must not cost anyone their plan of the day. */
const WINDOW_MIN = 15;
const USEFUL_MS = 3 * 60 * 60 * 1000;
const MAX_ITEMS = 12;

const clock = (at: number) => new Date(at + 6 * 3_600_000).toISOString().slice(11, 16);

/** «План на сегодня» at the hour the person has set, by the channels of the task reminders.
 *  Nothing is sent on a day with no tasks. */
@Injectable()
export class PlannerMorning {
  private readonly logger = new Logger(PlannerMorning.name);
  private running = false;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly push: PushService,
    private readonly planner: PlannerService
  ) {}

  @Cron('* * * * *')
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      await this.send(Date.now());
    } catch (err) {
      this.logger.error('Morning plans failed', err);
    } finally {
      this.running = false;
    }
  }

  private async send(now: number) {
    const db = this.supabase.client;
    const today = todayInBishkek(now);
    const start = now - WINDOW_MIN * 60_000;
    const { data, error } = await db
      .from('planner_settings')
      .select('user_id, remind_bot, remind_push')
      .or('remind_bot.eq.true,remind_push.eq.true')
      .lte('morning_time', clock(now))
      .gte('morning_time', todayInBishkek(start) === today ? clock(start) : '00:00');
    if (error) throw error;
    if (!data?.length) return;

    const userIds = data.map((s) => s.user_id as string);
    const [links, banned, sentPush, sentBot] = await Promise.all([
      db.from('telegram_links').select('user_id, telegram_id').in('user_id', userIds),
      db.from('profiles').select('id').in('id', userIds).eq('is_banned', true),
      db.from('push_queue').select('dedupe_key').in('dedupe_key', userIds.map((id) => `agenda:${id}:${today}`)),
      db.from('bot_reminders').select('dedupe_key').in('dedupe_key', userIds.map((id) => `agenda:${id}:${today}`))
    ]);
    for (const { error: failed } of [links, banned, sentPush, sentBot]) if (failed) throw failed;
    const chats = new Map((links.data ?? []).map((l) => [l.user_id as string, l.telegram_id as number]));
    const silenced = new Set((banned.data ?? []).map((p) => p.id as string));
    const pushed = new Set((sentPush.data ?? []).map((r) => r.dedupe_key as string));
    const told = new Set((sentBot.data ?? []).map((r) => r.dedupe_key as string));

    for (const row of data) {
      const userId = row.user_id as string;
      const key = `agenda:${userId}:${today}`;
      const chat = chats.get(userId);
      const toPush = row.remind_push && this.push.available && !pushed.has(key);
      const toBot = row.remind_bot && chat !== undefined && !told.has(key);
      if (silenced.has(userId) || (!toPush && !toBot)) continue;

      const { days, overdue } = await this.planner.agenda(userId, 1);
      const open = days[0].tasks.filter((t) => !t.done);
      if (!open.length && !overdue.length) continue;
      const items = open.map((t) => (t.time ? `${t.time} ${t.title}` : t.title));
      const until = new Date(now + USEFUL_MS).toISOString();
      if (toPush) {
        await this.push.enqueue([
          { user_id: userId, kind: 'tasks', payload: agendaMessage(items, overdue.length), dedupe_key: key, expires_at: until }
        ]);
      }
      if (toBot) {
        const { error: failed } = await db.from('bot_reminders').upsert(
          {
            chat_id: chat,
            fire_at: new Date(now).toISOString(),
            kind: 'agenda',
            payload: { items: items.slice(0, MAX_ITEMS), more: Math.max(0, items.length - MAX_ITEMS), overdue: overdue.length, until },
            dedupe_key: key
          },
          { onConflict: 'dedupe_key', ignoreDuplicates: true }
        );
        if (failed) throw failed;
      }
    }
  }
}
