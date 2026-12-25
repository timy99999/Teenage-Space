import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventRow, mapEvent } from '../common/mappers';
import { SupabaseService } from '../supabase/supabase.service';
import { missingFields, optionalFields } from './drafts-admin.service';
import { CheckKind, SaveCheckDto } from './dto/check.dto';
import { BrokenLink, eventLinks, LinkCheckerService } from './link-checker.service';
import { findSimilarPairs } from './similar-events';

interface CheckRow {
  event_id: string;
  kinds: CheckKind[];
  comment: string;
}

interface ReportRow {
  id: string;
  event_id: string;
  message: string;
  created_at: string;
}

const byId = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/** The same rules as for drafts, except that an online event needs no place. */
function gaps(event: ReturnType<typeof mapEvent>) {
  const fields = { ...event, address: event.place } as Parameters<typeof missingFields>[0];
  const online = event.modes.length > 0 && !event.modes.includes('offline');
  return {
    missing: missingFields(fields),
    optional: optionalFields(fields).filter((f) => !(online && f === 'место'))
  };
}

@Injectable()
export class ChecksAdminService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly links: LinkCheckerService
  ) {}

  async overview() {
    const db = this.supabase.client;
    const [events, checks, distinct, reports, broken] = await Promise.all([
      db.from('events').select('*').eq('archived', false).order('created_at', { ascending: false }),
      db.from('event_checks').select('event_id, kinds, comment'),
      db.from('event_distinct_pairs').select('event_a, event_b'),
      db.from('event_reports').select('id, event_id, message, created_at').order('created_at', { ascending: false }),
      this.links.broken()
    ]);
    const error = events.error ?? checks.error ?? distinct.error ?? reports.error;
    if (error) throw error;

    const published = (events.data as EventRow[]).map(mapEvent);
    const byEvent = new Map((checks.data as CheckRow[]).map((c) => [c.event_id, c]));
    const different = new Set(
      (distinct.data as { event_a: string; event_b: string }[]).map((p) => `${p.event_a} ${p.event_b}`)
    );
    // Past events in the voting are only here when an admin sent them.
    const upcoming = published.filter((e) => !e.isPast);

    return {
      items: published.map((event) => ({
        event,
        ...(event.isPast ? { missing: [], optional: [] } : gaps(event)),
        brokenLinks: event.isPast
          ? []
          : eventLinks(event).flatMap((l): BrokenLink[] => {
              const problem = broken.get(l.url);
              return problem ? [{ ...l, problem }] : [];
            }),
        kinds: byEvent.get(event.id)?.kinds ?? [],
        comment: byEvent.get(event.id)?.comment ?? '',
        reports: (reports.data as ReportRow[])
          .filter((r) => r.event_id === event.id)
          .map((r) => ({ id: r.id, message: r.message, createdAt: r.created_at }))
      })),
      pairs: findSimilarPairs(upcoming).filter(([a, b]) => !different.has(byId(a, b).join(' ')))
    };
  }

  async get(eventId: string) {
    const { data, error } = await this.supabase.client
      .from('event_checks')
      .select('kinds, comment')
      .eq('event_id', eventId)
      .maybeSingle();
    if (error) throw error;
    return data ?? { kinds: [], comment: '' };
  }

  async save(eventId: string, dto: SaveCheckDto, userId: string) {
    const table = this.supabase.client.from('event_checks');
    const { error } = dto.kinds.length
      ? await table.upsert({
          event_id: eventId,
          kinds: dto.kinds,
          comment: dto.comment.trim(),
          created_by: userId,
          updated_at: new Date().toISOString()
        })
      : await table.delete().eq('event_id', eventId);
    if (error?.code === '23503') throw new NotFoundException('Мероприятие не найдено');
    if (error) throw error;
  }

  async closeReport(id: string) {
    const { error } = await this.supabase.client.from('event_reports').delete().eq('id', id);
    if (error) throw error;
  }

  async markDistinct(a: string, b: string) {
    if (a === b) throw new BadRequestException('Нужны два разных мероприятия');
    const [event_a, event_b] = byId(a, b);
    const { error } = await this.supabase.client.from('event_distinct_pairs').upsert({ event_a, event_b });
    if (error?.code === '23503') throw new NotFoundException('Мероприятие не найдено');
    if (error) throw error;
  }
}
