import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays, bishkekTime, todayInBishkek } from '../common/bishkek';
import { SupabaseService } from '../supabase/supabase.service';
import type { PlannerSettingsDto, SubtaskDto, TaskDto } from './planner.dto';
import { nextFire, occursOn, Reminder, Repeat, Schedule } from './recurrence';

export const TASK_COLUMNS =
  'id, user_id, title, notes, day, start_time, deadline_day, deadline_time, priority, repeat, weekdays, repeat_until, subtasks, reminders, event_id, done_at';
/** Far above real use; keeps one account from filling the table. */
const MAX_OPEN = 500;
const PAGE = 1000;
const KEEP_DAYS = 365;
/** Texts of reminders already sent to Telegram. */
const KEEP_SENT_DAYS = 30;
/** Slot of a reminder put off from the bot; the task's own take 0–2. */
export const SNOOZE_SLOT = 3;
const HOUR_MS = 3_600_000;

export interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  day: string | null;
  start_time: string | null;
  deadline_day: string | null;
  deadline_time: string | null;
  priority: number;
  repeat: Repeat;
  weekdays: number[];
  repeat_until: string | null;
  subtasks: SubtaskDto[];
  reminders: Reminder[];
  event_id: string | null;
  done_at: string | null;
}

const hhmm = (time: string | null) => time?.slice(0, 5) ?? null;

export function scheduleOf(row: TaskRow): Schedule {
  return {
    day: row.day,
    startTime: hhmm(row.start_time),
    deadlineDay: row.deadline_day,
    deadlineTime: hhmm(row.deadline_time),
    repeat: row.repeat,
    weekdays: row.weekdays,
    repeatUntil: row.repeat_until
  };
}

function mapTask(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    ...scheduleOf(row),
    priority: row.priority,
    subtasks: row.subtasks,
    reminders: row.reminders,
    eventId: row.event_id,
    doneAt: row.done_at,
    /** Calendar day it was done on, in Bishkek. */
    doneDay: row.done_at ? todayInBishkek(Date.parse(row.done_at)) : null
  };
}

/** The dates, repeats and reminders have to agree with each other. */
function toRow(dto: TaskDto) {
  if (dto.startTime && !dto.day) throw new BadRequestException('Чтобы указать время, выберите день');
  if (dto.deadlineTime && !dto.deadlineDay) throw new BadRequestException('Чтобы указать время дедлайна, выберите его день');
  const repeats = dto.repeat !== 'none';
  if (repeats && !dto.day) throw new BadRequestException('Для повтора выберите первый день');
  if (repeats && dto.deadlineDay) throw new BadRequestException('У повторяющейся задачи не бывает дедлайна');
  if (dto.repeat === 'weekly' && !dto.weekdays.length) throw new BadRequestException('Выберите хотя бы один день недели');
  if (repeats && dto.repeatUntil && dto.repeatUntil < dto.day!) {
    throw new BadRequestException('Повтор заканчивается раньше, чем начинается');
  }

  const reminders = dto.reminders.map((r): Reminder => {
    const onDay = r.anchor === 'day';
    if (!(onDay ? dto.day : dto.deadlineDay)) throw new BadRequestException('Напоминанию не от чего отсчитывать время');
    if (r.minutesBefore !== undefined) {
      if (!(onDay ? dto.startTime : dto.deadlineTime)) throw new BadRequestException('Для такого напоминания укажите время');
      return { anchor: r.anchor, minutesBefore: r.minutesBefore };
    }
    if (!r.time) throw new BadRequestException('Укажите время напоминания');
    return { anchor: r.anchor, daysBefore: r.daysBefore ?? 0, time: r.time };
  });

  return {
    title: dto.title,
    notes: dto.notes,
    day: dto.day,
    start_time: dto.startTime,
    deadline_day: dto.deadlineDay,
    deadline_time: dto.deadlineTime,
    priority: dto.priority,
    repeat: dto.repeat,
    weekdays: dto.repeat === 'weekly' ? [...dto.weekdays].sort() : [],
    repeat_until: repeats ? dto.repeatUntil : null,
    subtasks: repeats ? [] : dto.subtasks.map(({ title, done }) => ({ title, done })),
    reminders,
    ...(dto.eventId !== undefined && { event_id: dto.eventId }),
    ...(repeats && { done_at: null })
  };
}

/** Tasks of the planner. Every query is scoped to the owner: the service-role client
 *  bypasses RLS. */
@Injectable()
export class PlannerService {
  private readonly logger = new Logger(PlannerService.name);

  constructor(private readonly supabase: SupabaseService) {}

  /** Everything still open, plus what was done or planned since `from`. */
  async list(userId: string, since: string) {
    const today = todayInBishkek();
    const db = this.supabase.client;

    const [open, done, settings] = await Promise.all([
      this.all<TaskRow>((a, b) =>
        db.from('planner_tasks').select(TASK_COLUMNS).eq('user_id', userId).is('done_at', null).order('created_at').order('id').range(a, b)
      ),
      this.all<TaskRow>((a, b) =>
        db
          .from('planner_tasks')
          .select(TASK_COLUMNS)
          .eq('user_id', userId)
          .not('done_at', 'is', null)
          .or(`done_at.gte.${bishkekTime(since, 0).toISOString()},day.gte.${since}`)
          .order('created_at')
          .order('id')
          .range(a, b)
      ),
      db.from('planner_settings').select('remind_bot, remind_push, lessons_on, morning_time').eq('user_id', userId).maybeSingle()
    ]);
    if (settings.error) throw settings.error;

    const days = open.some((t) => t.repeat !== 'none')
      ? await this.all<{ task_id: string; day: string; status: 'done' | 'skipped' }>((a, b) =>
          db
            .from('planner_task_days')
            .select('task_id, day, status, planner_tasks!inner(user_id)')
            .eq('planner_tasks.user_id', userId)
            .gte('day', since)
            .order('task_id')
            .order('day')
            .range(a, b)
        )
      : [];

    return {
      today,
      from: since,
      settings: {
        remindBot: (settings.data?.remind_bot as boolean | undefined) ?? false,
        remindPush: (settings.data?.remind_push as boolean | undefined) ?? false,
        lessonsOn: (settings.data?.lessons_on as boolean | undefined) ?? true,
        morningTime: hhmm((settings.data?.morning_time as string | null | undefined) ?? null)
      },
      tasks: [...open, ...done].map(mapTask),
      days: days.map((d) => ({ taskId: d.task_id, day: d.day, status: d.status }))
    };
  }

  async create(userId: string, dtos: TaskDto[]) {
    const rows = dtos.map((dto) => ({ user_id: userId, ...toRow(dto) }));
    const { count, error: countError } = await this.supabase.client
      .from('planner_tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('done_at', null);
    if (countError) throw countError;
    if ((count ?? 0) + rows.length > MAX_OPEN) throw new BadRequestException('Слишком много незавершённых задач');

    const { data, error } = await this.supabase.client
      .from('planner_tasks')
      .insert(rows)
      .select(TASK_COLUMNS);
    if (error?.code === '23503') throw new BadRequestException('Мероприятие не найдено');
    if (error) throw error;
    const created = (data ?? []) as TaskRow[];
    await Promise.all(created.map((task) => this.reschedule(task)));
    return created.map(mapTask);
  }

  async update(userId: string, id: string, dto: TaskDto) {
    return mapTask(await this.patch(userId, id, toRow(dto)));
  }

  async remove(userId: string, id: string): Promise<void> {
    const { error } = await this.supabase.client.from('planner_tasks').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  /** `day` matters to repeating tasks only. */
  async done(userId: string, id: string, day: string): Promise<void> {
    const task = await this.own(userId, id);
    if (task.repeat === 'none') {
      if (!task.done_at) await this.patch(userId, id, { done_at: new Date().toISOString() });
      return;
    }
    if (day > todayInBishkek()) throw new BadRequestException('Этот день ещё не наступил');
    await this.markDay(task, day, 'done');
  }

  async skip(userId: string, id: string, day: string): Promise<void> {
    const task = await this.own(userId, id);
    if (task.repeat === 'none') throw new BadRequestException('Пропустить можно только повторяющуюся задачу');
    await this.markDay(task, day, 'skipped');
  }

  /** Takes back `done` and `skip`. */
  async reopen(userId: string, id: string, day: string): Promise<void> {
    const task = await this.own(userId, id);
    if (task.repeat === 'none') {
      await this.patch(userId, id, { done_at: null });
      return;
    }
    const { error } = await this.supabase.client.from('planner_task_days').delete().eq('task_id', id).eq('day', day);
    if (error) throw error;
    await this.reschedule(task);
  }

  /** Repeating tasks have no single day to move, so they are left alone. */
  async move(userId: string, ids: string[], day: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('planner_tasks')
      .update({ day })
      .in('id', ids)
      .eq('user_id', userId)
      .eq('repeat', 'none')
      .select(TASK_COLUMNS);
    if (error) throw error;
    await Promise.all(((data ?? []) as TaskRow[]).map((t) => this.reschedule(t)));
  }

  async saveSettings(userId: string, dto: PlannerSettingsDto): Promise<void> {
    const { error } = await this.supabase.client
      .from('planner_settings')
      // Left out, a setting stays as it was.
      .upsert({
        user_id: userId,
        remind_bot: dto.remindBot,
        remind_push: dto.remindPush,
        ...(dto.lessonsOn !== undefined && { lessons_on: dto.lessonsOn }),
        ...(dto.morningTime !== undefined && { morning_time: dto.morningTime })
      });
    if (error) throw error;
  }

  /** Tasks asked for in Telegram. A reminder with nowhere to go would be lost, so the bot is
   *  switched on for it: the person has just asked there to be reminded. */
  async createFromBot(userId: string, dtos: TaskDto[]) {
    const created = await this.create(userId, dtos);
    const { data, error } = await this.supabase.client
      .from('planner_settings')
      .select('remind_bot, remind_push')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    let remindBot = !!data?.remind_bot;
    const remindPush = !!data?.remind_push;
    if (!remindBot && !remindPush && dtos.some((t) => t.reminders.length)) {
      await this.saveSettings(userId, { remindBot: true, remindPush: false });
      remindBot = true;
    }
    return { ids: created.map((t) => t.id), remindBot, remindPush };
  }

  /** What is ahead, from today on, in brief. */
  async agenda(userId: string, count: number) {
    const db = this.supabase.client;
    const today = todayInBishkek();
    const [rows, marks] = await Promise.all([
      this.all<TaskRow>((a, b) =>
        db.from('planner_tasks').select(TASK_COLUMNS).eq('user_id', userId).is('done_at', null).order('created_at').order('id').range(a, b)
      ),
      this.all<{ task_id: string; day: string; status: string }>((a, b) =>
        db
          .from('planner_task_days')
          .select('task_id, day, status, planner_tasks!inner(user_id)')
          .eq('planner_tasks.user_id', userId)
          .gte('day', today)
          .order('task_id')
          .order('day')
          .range(a, b)
      )
    ]);
    const status = new Map(marks.map((m) => [`${m.task_id}:${m.day}`, m.status]));
    const brief = (t: TaskRow, time: string | null, done = false) => ({
      id: t.id,
      title: t.title,
      time: hhmm(time),
      day: t.day,
      deadlineDay: t.deadline_day,
      deadlineTime: hhmm(t.deadline_time),
      priority: t.priority,
      repeats: t.repeat !== 'none',
      done
    });
    const due = (t: TaskRow) => t.day ?? t.deadline_day;
    return {
      today,
      days: Array.from({ length: count }, (_, i) => {
        const day = addDays(today, i);
        const tasks = rows
          .flatMap((t) => {
            if (occursOn(scheduleOf(t), day)) {
              const mark = status.get(`${t.id}:${day}`);
              return mark === 'skipped' ? [] : [brief(t, t.start_time, mark === 'done')];
            }
            return !t.day && t.deadline_day === day ? [brief(t, t.deadline_time)] : [];
          })
          .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.priority - b.priority);
        return { day, tasks };
      }),
      overdue: rows.filter((t) => t.repeat === 'none' && due(t) !== null && due(t)! < today).map((t) => brief(t, null)),
      undated: rows.filter((t) => !due(t)).map((t) => brief(t, null))
    };
  }

  /** The buttons under a reminder: ask again in an hour, or tomorrow at the same time.
   *  «Tomorrow» also moves a one-off task that would otherwise be overdue by then. */
  async snooze(userId: string, id: string, until: 'hour' | 'tomorrow', day: string | null): Promise<void> {
    let task = await this.own(userId, id);
    if (task.done_at) return;
    const now = Date.now();
    const fireAt = now + (until === 'hour' ? HOUR_MS : 24 * HOUR_MS);
    const tomorrow = addDays(todayInBishkek(now), 1);
    if (until === 'tomorrow' && task.repeat === 'none' && task.day && task.day < tomorrow) {
      task = await this.patch(userId, id, { day: tomorrow });
      // Its own reminder may already come tomorrow; two would be a nuisance.
      const own = task.reminders.map((r) => nextFire(scheduleOf(task), r, now, new Set()));
      if (own.some((f) => f && todayInBishkek(f.at) === tomorrow)) return;
    }
    const { error } = await this.supabase.client.from('planner_reminders').upsert({
      task_id: id,
      slot: SNOOZE_SLOT,
      occurrence_day: task.repeat === 'none' ? task.day : day,
      fire_at: new Date(fireAt).toISOString()
    });
    if (error) throw error;
  }

  @Cron('35 18 * * *') // 00:35 in Asia/Bishkek
  async cleanUp() {
    const db = this.supabase.client;
    const oldest = addDays(todayInBishkek(), -KEEP_DAYS);
    const results = await Promise.all([
      db.from('planner_tasks').delete().lt('done_at', bishkekTime(oldest, 0).toISOString()),
      db.from('planner_tasks').delete().lt('repeat_until', oldest),
      db.from('planner_task_days').delete().lt('day', oldest),
      db
        .from('bot_reminders')
        .delete()
        .in('kind', ['task', 'agenda', 'report'])
        .lt('fire_at', new Date(Date.now() - KEEP_SENT_DAYS * 24 * HOUR_MS).toISOString())
    ]);
    for (const { error } of results) if (error) this.logger.error('Planner cleanup failed', error);
  }

  /** Days of a repeating task that need no more reminding. */
  async closedDays(task: TaskRow): Promise<Set<string>> {
    if (task.repeat === 'none') return new Set();
    const { data, error } = await this.supabase.client
      .from('planner_task_days')
      .select('day')
      .eq('task_id', task.id)
      .gte('day', todayInBishkek());
    if (error) throw error;
    return new Set((data ?? []).map((d) => d.day as string));
  }

  private async markDay(task: TaskRow, day: string, status: 'done' | 'skipped') {
    if (!occursOn(scheduleOf(task), day)) throw new BadRequestException('На этот день задача не запланирована');
    const { error } = await this.supabase.client
      .from('planner_task_days')
      .upsert({ task_id: task.id, day, status, marked_at: new Date().toISOString() });
    if (error) throw error;
    await this.reschedule(task);
  }

  /** Sets when each reminder of the task goes off next. A put-off one is dropped: the
   *  person has just dealt with the task. */
  private async reschedule(task: TaskRow): Promise<void> {
    const closed = await this.closedDays(task);
    const now = Date.now();
    const rows = task.done_at
      ? []
      : task.reminders.flatMap((reminder, slot) => {
          const fire = nextFire(scheduleOf(task), reminder, now, closed);
          return fire
            ? [{ task_id: task.id, slot, occurrence_day: fire.day, fire_at: new Date(fire.at).toISOString() }]
            : [];
        });
    const db = this.supabase.client;
    if (rows.length) {
      const { error } = await db.from('planner_reminders').upsert(rows);
      if (error) throw error;
    }
    let stale = db.from('planner_reminders').delete().eq('task_id', task.id);
    if (rows.length) stale = stale.not('slot', 'in', `(${rows.map((r) => r.slot).join(',')})`);
    const { error } = await stale;
    if (error) throw error;
  }

  private async patch(userId: string, id: string, change: Partial<TaskRow>): Promise<TaskRow> {
    const { data, error } = await this.supabase.client
      .from('planner_tasks')
      .update(change)
      .eq('id', id)
      .eq('user_id', userId)
      .select(TASK_COLUMNS)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Задача не найдена');
    await this.reschedule(data as TaskRow);
    return data as TaskRow;
  }

  private async own(userId: string, id: string): Promise<TaskRow> {
    const { data, error } = await this.supabase.client
      .from('planner_tasks')
      .select(TASK_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Задача не найдена');
    return data as TaskRow;
  }

  /** PostgREST returns at most 1000 rows at a time. */
  private async all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await page(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...((data ?? []) as T[]));
      if ((data?.length ?? 0) < PAGE) return rows;
    }
  }
}
