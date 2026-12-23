import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EventRow, mapEvent } from '../common/mappers';
import { SupabaseService } from '../supabase/supabase.service';
import { EventDates, isMonthOver } from './month-over';

const DATE_COLUMNS = 'event_date, event_date_end, deadline_date';

/** The user's personal calendar. Unlike the catalogue it keeps archived events: what
 *  someone signed up for must not vanish when registration closes. */
@Injectable()
export class CalendarService implements OnModuleInit {
  private readonly logger = new Logger(CalendarService.name);

  constructor(private readonly supabase: SupabaseService) {}

  onModuleInit() {
    this.removeFinished().catch((err) => this.logger.error('Startup calendar sweep failed', err));
  }

  async list(userId: string) {
    const { data, error } = await this.supabase.client
      .from('calendar_events')
      .select('created_at, events(*)')
      .eq('user_id', userId)
      .order('created_at');
    if (error) throw error;
    return (data ?? [])
      .map((r) => r.events as unknown as EventRow)
      // The nightly sweep may not have run yet.
      .filter((e) => !isMonthOver(e))
      .map(mapEvent);
  }

  async add(userId: string, eventId: string): Promise<void> {
    const { data: event, error: findError } = await this.supabase.client
      .from('events')
      .select(DATE_COLUMNS)
      .eq('id', eventId)
      .maybeSingle();
    if (findError) throw findError;
    if (!event) throw new NotFoundException('Мероприятие не найдено');
    if (isMonthOver(event as EventDates)) throw new BadRequestException('Это мероприятие уже прошло');

    const { error } = await this.supabase.client
      .from('calendar_events')
      .upsert({ user_id: userId, event_id: eventId }, { onConflict: 'user_id,event_id', ignoreDuplicates: true });
    if (error) throw error;
  }

  async remove(userId: string, eventId: string): Promise<void> {
    const { error } = await this.supabase.client
      .from('calendar_events')
      .delete()
      .eq('user_id', userId)
      .eq('event_id', eventId);
    if (error) throw error;
  }

  /** Drops events from everyone's calendar once their month has ended. */
  @Cron('5 18 * * *') // 00:05 in Asia/Bishkek
  async removeFinished(): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('events')
      .select(`id, ${DATE_COLUMNS}, calendar_events!inner(event_id)`)
      .limit(1, { referencedTable: 'calendar_events' });
    if (error) throw error;
    const finished = ((data ?? []) as unknown as (EventDates & { id: string })[])
      .filter((e) => isMonthOver(e))
      .map((e) => e.id);
    if (!finished.length) return;

    const { error: deleteError } = await this.supabase.client.from('calendar_events').delete().in('event_id', finished);
    if (deleteError) throw deleteError;
    this.logger.log(`Removed ${finished.length} finished event(s) from personal calendars`);
  }
}
