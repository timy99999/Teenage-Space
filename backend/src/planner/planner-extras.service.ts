import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays, bishkekTime, todayInBishkek } from '../common/bishkek';
import { SupabaseService } from '../supabase/supabase.service';
import type { FocusDto, GoalDto, LessonDto } from './planner-extras.dto';
import { weekdayOf } from './recurrence';

const MAX_GOALS = 30;
const MAX_LESSONS = 100;
const KEEP_DAYS = 365;
const DAY_MS = 86_400_000;
const GOAL_COLUMNS = 'id, title, period, start_day, done_at';
const LESSON_COLUMNS = 'id, title, weekday, start_time, end_time, room';

interface GoalRow {
  id: string;
  title: string;
  period: 'week' | 'month';
  start_day: string;
  done_at: string | null;
}

interface LessonRow {
  id: string;
  title: string;
  weekday: number;
  start_time: string;
  end_time: string;
  room: string;
}

const mapGoal = (g: GoalRow) => ({ id: g.id, title: g.title, period: g.period, startDay: g.start_day, done: !!g.done_at });
const mapLesson = (l: LessonRow) => ({
  id: l.id,
  title: l.title,
  weekday: l.weekday,
  startTime: l.start_time.slice(0, 5),
  endTime: l.end_time.slice(0, 5),
  room: l.room
});

function lessonRow(dto: LessonDto) {
  if (dto.endTime <= dto.startTime) throw new BadRequestException('Урок заканчивается раньше, чем начинается');
  return { title: dto.title, weekday: dto.weekday, start_time: dto.startTime, end_time: dto.endTime, room: dto.room };
}

/** Goals, the class schedule and pomodoros. Every query is scoped to the owner: the
 *  service-role client bypasses RLS. */
@Injectable()
export class PlannerExtrasService {
  private readonly logger = new Logger(PlannerExtrasService.name);

  constructor(private readonly supabase: SupabaseService) {}

  async list(userId: string, since: string) {
    const db = this.supabase.client;
    const [goals, lessons, focus] = await Promise.all([
      db
        .from('planner_goals')
        .select(GOAL_COLUMNS)
        .eq('user_id', userId)
        // A month that began before `since` may still be going on.
        .gte('start_day', addDays(since, -31))
        .order('created_at'),
      db.from('planner_lessons').select(LESSON_COLUMNS).eq('user_id', userId).order('weekday').order('start_time'),
      db
        .from('planner_focus')
        .select('task_id, minutes, finished_at')
        .eq('user_id', userId)
        .gte('finished_at', bishkekTime(since, 0).toISOString())
        .order('finished_at', { ascending: false })
    ]);
    for (const { error } of [goals, lessons, focus]) if (error) throw error;
    return {
      goals: ((goals.data ?? []) as GoalRow[]).map(mapGoal),
      lessons: ((lessons.data ?? []) as LessonRow[]).map(mapLesson),
      focus: (focus.data ?? []).map((f) => ({
        taskId: f.task_id as string | null,
        minutes: f.minutes as number,
        day: todayInBishkek(Date.parse(f.finished_at as string))
      }))
    };
  }

  async addGoal(userId: string, dto: GoalDto) {
    const start = dto.period === 'week' ? addDays(dto.day, 1 - weekdayOf(dto.day)) : `${dto.day.slice(0, 7)}-01`;
    const db = this.supabase.client;
    const { count, error: countError } = await db
      .from('planner_goals')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('period', dto.period)
      .eq('start_day', start);
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_GOALS) throw new BadRequestException('Слишком много целей на один период');
    const { data, error } = await db
      .from('planner_goals')
      .insert({ user_id: userId, title: dto.title, period: dto.period, start_day: start })
      .select(GOAL_COLUMNS)
      .single();
    if (error) throw error;
    return mapGoal(data as GoalRow);
  }

  async setGoalDone(userId: string, id: string, done: boolean): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('planner_goals')
      .update({ done_at: done ? new Date().toISOString() : null })
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    if (error) throw error;
    if (!data?.length) throw new NotFoundException('Цель не найдена');
  }

  async removeGoal(userId: string, id: string): Promise<void> {
    const { error } = await this.supabase.client.from('planner_goals').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  async addLesson(userId: string, dto: LessonDto) {
    const row = lessonRow(dto);
    const db = this.supabase.client;
    const { count, error: countError } = await db
      .from('planner_lessons')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_LESSONS) throw new BadRequestException('Слишком много уроков');
    const { data, error } = await db.from('planner_lessons').insert({ user_id: userId, ...row }).select(LESSON_COLUMNS).single();
    if (error) throw error;
    return mapLesson(data as LessonRow);
  }

  async updateLesson(userId: string, id: string, dto: LessonDto) {
    const { data, error } = await this.supabase.client
      .from('planner_lessons')
      .update(lessonRow(dto))
      .eq('id', id)
      .eq('user_id', userId)
      .select(LESSON_COLUMNS)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Урок не найден');
    return mapLesson(data as LessonRow);
  }

  async removeLesson(userId: string, id: string): Promise<void> {
    const { error } = await this.supabase.client.from('planner_lessons').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  async addFocus(userId: string, dto: FocusDto): Promise<void> {
    // The timer may have run out while the page was closed, but not long ago.
    const at = Date.parse(dto.finishedAt);
    const now = Date.now();
    if (at > now + 5 * 60_000 || at < now - 2 * DAY_MS) throw new BadRequestException('Неверное время');
    const db = this.supabase.client;
    let taskId: string | null = null;
    if (dto.taskId) {
      // Deleted meanwhile: the minutes still count.
      const { data, error } = await db.from('planner_tasks').select('id').eq('id', dto.taskId).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      taskId = (data?.id as string | undefined) ?? null;
    }
    const { error } = await db
      .from('planner_focus')
      .upsert(
        { id: dto.id, user_id: userId, task_id: taskId, minutes: dto.minutes, finished_at: new Date(at).toISOString() },
        { onConflict: 'id', ignoreDuplicates: true }
      );
    if (error) throw error;
  }

  @Cron('45 18 * * *') // 00:45 in Asia/Bishkek
  async cleanUp() {
    const db = this.supabase.client;
    const oldest = addDays(todayInBishkek(), -KEEP_DAYS);
    const results = await Promise.all([
      db.from('planner_goals').delete().lt('start_day', oldest),
      db.from('planner_focus').delete().lt('finished_at', bishkekTime(oldest, 0).toISOString()),
      db.from('bot_drafts').delete().lt('created_at', new Date(Date.now() - DAY_MS).toISOString())
    ]);
    for (const { error } of results) if (error) this.logger.error('Planner cleanup failed', error);
  }
}
