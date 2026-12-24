import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays, todayInBishkek } from '../common/bishkek';
import { taskMessage } from '../push/messages';
import { PushService, QueueItem } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';
import { PlannerService, scheduleOf, SNOOZE_SLOT, TASK_COLUMNS, TaskRow } from './planner.service';
import { nextFire } from './recurrence';

const BATCH = 200;
/** «In an hour» is no use after the hour has passed, say if the server was down. */
const LATE_MS = 2 * 60 * 60 * 1000;
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

interface DueRow {
  task_id: string;
  slot: number;
  occurrence_day: string | null;
  fire_at: string;
  planner_tasks: TaskRow;
}

function when(day: string, time: string | null, today: string): string {
  const [, month, date] = day.split('-').map(Number);
  const name = day === today ? 'сегодня' : day === addDays(today, 1) ? 'завтра' : `${date} ${MONTHS[month - 1]}`;
  return time ? `${name} в ${time}` : name;
}

/** «Сегодня в 18:00», «Дедлайн завтра». */
export function describe(row: Pick<DueRow, 'slot' | 'occurrence_day'>, task: TaskRow, today: string): string {
  const { startTime, deadlineDay, deadlineTime } = scheduleOf(task);
  const day = row.occurrence_day;
  const aboutDeadline = row.slot === SNOOZE_SLOT ? !day : task.reminders[row.slot]?.anchor === 'deadline';
  if (aboutDeadline && deadlineDay) return `Дедлайн ${when(deadlineDay, deadlineTime, today)}`;
  if (!day) return '';
  const text = when(day, startTime, today);
  return text[0].toUpperCase() + text.slice(1);
}

/** Every minute hands the reminders that are due to the bot's and the push queue, then
 *  sets the next time for tasks that repeat. */
@Injectable()
export class PlannerReminder {
  private readonly logger = new Logger(PlannerReminder.name);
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
      while ((await this.batch(Date.now())) === BATCH);
    } catch (err) {
      this.logger.error('Task reminders failed', err);
    } finally {
      this.running = false;
    }
  }

  private async batch(now: number): Promise<number> {
    const db = this.supabase.client;
    const { data, error } = await db
      .from('planner_reminders')
      .select(`task_id, slot, occurrence_day, fire_at, planner_tasks!inner(${TASK_COLUMNS})`)
      .lte('fire_at', new Date(now).toISOString())
      .order('fire_at')
      .order('task_id')
      .limit(BATCH);
    if (error) throw error;
    const rows = (data ?? []) as unknown as DueRow[];
    if (!rows.length) return 0;

    await this.send(
      rows.filter((r) => !r.planner_tasks.done_at && now - Date.parse(r.fire_at) < LATE_MS),
      todayInBishkek(now)
    );
    for (const row of rows) await this.advance(row, now);
    return rows.length;
  }

  private async send(rows: DueRow[], today: string) {
    if (!rows.length) return;
    const db = this.supabase.client;
    const userIds = [...new Set(rows.map((r) => r.planner_tasks.user_id))];
    const [settings, links, banned] = await Promise.all([
      db.from('planner_settings').select('user_id, remind_bot, remind_push').in('user_id', userIds),
      db.from('telegram_links').select('user_id, telegram_id').in('user_id', userIds),
      db.from('profiles').select('id').in('id', userIds).eq('is_banned', true)
    ]);
    for (const { error } of [settings, links, banned]) if (error) throw error;
    const channels = new Map((settings.data ?? []).map((s) => [s.user_id as string, s]));
    const chats = new Map((links.data ?? []).map((l) => [l.user_id as string, l.telegram_id as number]));
    const silenced = new Set((banned.data ?? []).map((p) => p.id as string));

    const toPush: QueueItem[] = [];
    const toBot: object[] = [];
    for (const row of rows) {
      const task = row.planner_tasks;
      const channel = channels.get(task.user_id);
      if (!channel || silenced.has(task.user_id)) continue;
      const text = describe(row, task, today);
      const until = new Date(Date.parse(row.fire_at) + LATE_MS).toISOString();
      // During a deploy two servers run at once; the key keeps the reminder single.
      const key = `task:${row.task_id}:${row.slot}:${Date.parse(row.fire_at)}`;
      if (channel.remind_push && this.push.available) {
        toPush.push({ user_id: task.user_id, kind: 'tasks', payload: taskMessage(task.title, text), dedupe_key: key, expires_at: until });
      }
      const chat = chats.get(task.user_id);
      if (channel.remind_bot && chat !== undefined) {
        toBot.push({
          chat_id: chat,
          fire_at: row.fire_at,
          kind: 'task',
          payload: { task_id: row.task_id, day: row.occurrence_day, title: task.title, when: text, until },
          dedupe_key: key
        });
      }
    }
    await this.push.enqueue(toPush);
    if (toBot.length) {
      const { error } = await db.from('bot_reminders').upsert(toBot, { onConflict: 'dedupe_key', ignoreDuplicates: true });
      if (error) throw error;
    }
  }

  /** Matching on fire_at leaves alone a reminder the person has changed meanwhile. */
  private async advance(row: DueRow, now: number) {
    const task = row.planner_tasks;
    const reminder = row.slot === SNOOZE_SLOT ? undefined : task.reminders[row.slot];
    const next =
      reminder && !task.done_at
        ? nextFire(scheduleOf(task), reminder, Math.max(now, Date.parse(row.fire_at)), await this.planner.closedDays(task))
        : null;
    const table = this.supabase.client.from('planner_reminders');
    const { error } = await (next
      ? table.update({ occurrence_day: next.day, fire_at: new Date(next.at).toISOString() })
      : table.delete()
    )
      .eq('task_id', row.task_id)
      .eq('slot', row.slot)
      .eq('fire_at', row.fire_at);
    if (error) throw error;
  }
}
