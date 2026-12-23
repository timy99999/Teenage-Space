import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { todayInBishkek } from '../common/bishkek';
import { SupabaseService } from '../supabase/supabase.service';
import { PersonalEventDto } from './personal-event.dto';

const COLUMNS = 'id, day, start_time, title, description, color';
/** Far above real use; keeps one account from filling the table. */
const MAX_PER_USER = 500;

interface PersonalEventRow {
  id: string;
  day: string;
  start_time: string | null;
  title: string;
  description: string;
  color: string;
}

function mapPersonalEvent(row: PersonalEventRow) {
  return {
    id: row.id,
    day: row.day,
    time: row.start_time?.slice(0, 5) ?? null,
    title: row.title,
    description: row.description,
    color: row.color
  };
}

function toRow(dto: PersonalEventDto) {
  return {
    day: dto.day,
    start_time: dto.time,
    title: dto.title,
    description: dto.description,
    color: dto.color
  };
}

const monthStart = () => `${todayInBishkek().slice(0, 7)}-01`;

/** Events users write into their own calendar. Every query is scoped to the owner: the
 *  service-role client bypasses RLS. */
@Injectable()
export class PersonalEventsService implements OnModuleInit {
  private readonly logger = new Logger(PersonalEventsService.name);

  constructor(private readonly supabase: SupabaseService) {}

  onModuleInit() {
    this.removeFinished().catch((err) => this.logger.error('Startup personal events sweep failed', err));
  }

  async list(userId: string) {
    const { data, error } = await this.supabase.client
      .from('personal_events')
      .select(COLUMNS)
      .eq('user_id', userId)
      .gte('day', monthStart())
      .order('day');
    if (error) throw error;
    return ((data ?? []) as PersonalEventRow[]).map(mapPersonalEvent);
  }

  async create(userId: string, dto: PersonalEventDto) {
    this.assertMonthOpen(dto.day);
    const { count, error: countError } = await this.supabase.client
      .from('personal_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_PER_USER) throw new BadRequestException('В календаре слишком много своих мероприятий');

    const { data, error } = await this.supabase.client
      .from('personal_events')
      .insert({ user_id: userId, ...toRow(dto) })
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return mapPersonalEvent(data as PersonalEventRow);
  }

  async update(userId: string, id: string, dto: PersonalEventDto) {
    this.assertMonthOpen(dto.day);
    const { data, error } = await this.supabase.client
      .from('personal_events')
      .update(toRow(dto))
      .eq('id', id)
      .eq('user_id', userId)
      .select(COLUMNS)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Мероприятие не найдено');
    return mapPersonalEvent(data as PersonalEventRow);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { error } = await this.supabase.client.from('personal_events').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  /** Same rule as for catalogue events: gone once their month has ended. */
  @Cron('5 18 * * *') // 00:05 in Asia/Bishkek
  async removeFinished(): Promise<void> {
    const { error } = await this.supabase.client.from('personal_events').delete().lt('day', monthStart());
    if (error) throw error;
  }

  private assertMonthOpen(day: string) {
    if (day < monthStart()) throw new BadRequestException('Этот месяц уже закончился');
  }
}
