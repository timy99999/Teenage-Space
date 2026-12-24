import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { addDays, todayInBishkek } from '../common/bishkek';
import { SupabaseService } from '../supabase/supabase.service';
import { HabitDto, MAX_HABITS, Remind } from './habits.dto';

interface HabitRow {
  id: string;
  title: string;
  weekdays: number[];
  start_day: string;
  color: number | null;
}

/** ISO weekday: 1 = Monday. */
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Newest marks read per habit: also the most rows the database gives in one answer.
 *  Almost three years of every day, so that long streaks are counted in full. */
const MARKS_PER_HABIT = 1000;
const MAX_SKIPS = 1000;

const toRow = (dto: HabitDto) => ({
  title: dto.title,
  weekdays: [...dto.weekdays].sort(),
  ...(dto.color !== undefined && { color: dto.color })
});

/** The habit tracker. Every query is scoped to the owner: the service-role client
 *  bypasses RLS. */
@Injectable()
export class HabitsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** The habits with their whole history: the page counts streaks and pages through days itself. */
  async week(userId: string, anyDay?: string) {
    const today = todayInBishkek();
    const day = anyDay ?? today;
    const monday = addDays(day, 1 - weekdayOf(day));

    const [habits, settings, skips] = await Promise.all([
      this.supabase.client.from('habits').select('id, title, weekdays, start_day, color').eq('user_id', userId).order('seq'),
      this.supabase.client.from('habit_settings').select('settled_through, remind').eq('user_id', userId).maybeSingle(),
      this.supabase.client
        .from('habit_skips')
        .select('day')
        .eq('user_id', userId)
        .order('day', { ascending: false })
        .limit(MAX_SKIPS)
    ]);
    if (habits.error) throw habits.error;
    if (settings.error) throw settings.error;
    if (skips.error) throw skips.error;
    const rows = (habits.data ?? []) as HabitRow[];

    const marks = await Promise.all(
      rows.map(async (h) => {
        const { data, error } = await this.supabase.client
          .from('habit_marks')
          .select('day')
          .eq('habit_id', h.id)
          .order('day', { ascending: false })
          .limit(MARKS_PER_HABIT);
        if (error) throw error;
        return (data ?? []).map((m) => ({ habitId: h.id, day: m.day as string }));
      })
    );

    return {
      today,
      monday,
      settledThrough: (settings.data?.settled_through as string | undefined) ?? null,
      remind: (settings.data?.remind as Remind | undefined) ?? 'off',
      habits: rows.map((h) => ({ id: h.id, title: h.title, weekdays: h.weekdays, startDay: h.start_day, color: h.color })),
      marks: marks.flat(),
      skips: (skips.data ?? []).map((s) => s.day as string)
    };
  }

  async create(userId: string, habits: HabitDto[]): Promise<void> {
    const { count, error: countError } = await this.supabase.client
      .from('habits')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (countError) throw countError;
    if ((count ?? 0) + habits.length > MAX_HABITS) {
      throw new BadRequestException(`Можно вести не больше ${MAX_HABITS} привычек`);
    }
    const start_day = todayInBishkek();
    const { error } = await this.supabase.client
      .from('habits')
      .insert(habits.map((h) => ({ user_id: userId, start_day, ...toRow(h) })));
    if (error) throw error;
  }

  async update(userId: string, id: string, dto: HabitDto): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('habits')
      .update(toRow(dto))
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    if (error) throw error;
    if (!data?.length) throw new NotFoundException('Привычка не найдена');
  }

  /** Its marks go with it. */
  async remove(userId: string, id: string): Promise<void> {
    const { error } = await this.supabase.client.from('habits').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  async mark(userId: string, id: string, day: string): Promise<void> {
    const habit = await this.own(userId, id);
    if (day > todayInBishkek()) throw new BadRequestException('Этот день ещё не наступил');
    if (day < habit.start_day || !habit.weekdays.includes(weekdayOf(day))) {
      throw new BadRequestException('На этот день привычка не запланирована');
    }
    const { error } = await this.supabase.client
      .from('habit_marks')
      .upsert({ habit_id: id, day }, { onConflict: 'habit_id,day', ignoreDuplicates: true });
    if (error) throw error;
  }

  async unmark(userId: string, id: string, day: string): Promise<void> {
    await this.own(userId, id);
    const { error } = await this.supabase.client.from('habit_marks').delete().eq('habit_id', id).eq('day', day);
    if (error) throw error;
  }

  async skip(userId: string, day: string): Promise<void> {
    if (day > todayInBishkek()) throw new BadRequestException('Этот день ещё не наступил');
    const { error } = await this.supabase.client
      .from('habit_skips')
      .upsert({ user_id: userId, day }, { onConflict: 'user_id,day', ignoreDuplicates: true });
    if (error) throw error;
  }

  async unskip(userId: string, day: string): Promise<void> {
    const { error } = await this.supabase.client.from('habit_skips').delete().eq('user_id', userId).eq('day', day);
    if (error) throw error;
  }

  /** «Сохранить»: whatever is still blank on the days that are over counts as missed. */
  async settle(userId: string): Promise<void> {
    await this.saveSettings(userId, { settled_through: addDays(todayInBishkek(), -1) });
  }

  async setRemind(userId: string, remind: Remind): Promise<void> {
    await this.saveSettings(userId, { remind });
  }

  private async saveSettings(userId: string, patch: { settled_through?: string; remind?: Remind }) {
    const { error } = await this.supabase.client.from('habit_settings').upsert({ user_id: userId, ...patch });
    if (error) throw error;
  }

  private async own(userId: string, id: string): Promise<HabitRow> {
    const { data, error } = await this.supabase.client
      .from('habits')
      .select('id, title, weekdays, start_day, color')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Привычка не найдена');
    return data as HabitRow;
  }
}
