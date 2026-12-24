import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { addDays, todayInBishkek } from '../common/bishkek';
import { SupabaseService } from '../supabase/supabase.service';
import { HabitDto, MAX_HABITS, Remind } from './habits.dto';

interface HabitRow {
  id: string;
  title: string;
  weekdays: number[];
  start_day: string;
}

/** ISO weekday: 1 = Monday. */
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

const toRow = (dto: HabitDto) => ({ title: dto.title, weekdays: [...dto.weekdays].sort() });

/** The habit tracker. Every query is scoped to the owner: the service-role client
 *  bypasses RLS. */
@Injectable()
export class HabitsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** The habits with the marks of one week and of the week before it, to compare with. */
  async week(userId: string, anyDay?: string) {
    const today = todayInBishkek();
    const day = anyDay ?? today;
    const monday = addDays(day, 1 - weekdayOf(day));

    const [habits, settings] = await Promise.all([
      this.supabase.client.from('habits').select('id, title, weekdays, start_day').eq('user_id', userId).order('seq'),
      this.supabase.client.from('habit_settings').select('settled_through, remind').eq('user_id', userId).maybeSingle()
    ]);
    if (habits.error) throw habits.error;
    if (settings.error) throw settings.error;
    const rows = (habits.data ?? []) as HabitRow[];

    const marks = rows.length
      ? await this.supabase.client
          .from('habit_marks')
          .select('habit_id, day')
          .in(
            'habit_id',
            rows.map((h) => h.id)
          )
          .gte('day', addDays(monday, -7))
          .lte('day', addDays(monday, 6))
      : { data: [], error: null };
    if (marks.error) throw marks.error;

    return {
      today,
      monday,
      settledThrough: (settings.data?.settled_through as string | undefined) ?? null,
      remind: (settings.data?.remind as Remind | undefined) ?? 'off',
      habits: rows.map((h) => ({ id: h.id, title: h.title, weekdays: h.weekdays, startDay: h.start_day })),
      marks: (marks.data ?? []).map((m) => ({ habitId: m.habit_id as string, day: m.day as string }))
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
      .select('id, title, weekdays, start_day')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Привычка не найдена');
    return data as HabitRow;
  }
}
