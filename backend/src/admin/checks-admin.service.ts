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
  user_id: string | null;
}

interface Reporter {
  id: string;
  name: string | null;
  last_name: string | null;
  username: string | null;
}

const byId = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

/** The same rules as for drafts. */
function gaps(event: ReturnType<typeof mapEvent>) {
  const fields = { ...event, address: event.place } as Parameters<typeof missingFields>[0];
  return { missing: missingFields(fields), optional: optionalFields(fields) };
}

/** Empty again only for what an admin has not marked «Проверено» yet. */
function unreviewed(found: ReturnType<typeof gaps>, reviewed: Set<string>) {
  const seen = [...found.missing, ...found.optional].every((f) => reviewed.has(f));
  return seen ? { missing: [], optional: [] } : found;
}

@Injectable()
export class ChecksAdminService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly links: LinkCheckerService
  ) {}

  async overview() {
    const db = this.supabase.client;
    const [events, checks, distinct, reports, broken, reviewed] = await Promise.all([
      db.from('events').select('*').eq('archived', false).order('created_at', { ascending: false }),
      db.from('event_checks').select('event_id, kinds, comment'),
      db.from('event_distinct_pairs').select('event_a, event_b'),
      db.from('event_reports').select('id, event_id, message, created_at, user_id').order('created_at', { ascending: false }),
      this.links.broken(),
      db.from('event_reviewed_gaps').select('event_id, fields')
    ]);
    const error = events.error ?? checks.error ?? distinct.error ?? reports.error;
    if (error) throw error;

    const reportRows = reports.data as ReportRow[];
    const authors = await this.reporters(reportRows);

    // Not fatal: without the table the page still works, with nothing counted as reviewed.
    const seen = new Map(
      ((reviewed.data ?? []) as { event_id: string; fields: string[] }[]).map((r) => [r.event_id, new Set(r.fields)])
    );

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
        ...(event.isPast ? { missing: [], optional: [] } : unreviewed(gaps(event), seen.get(event.id) ?? new Set())),
        brokenLinks: event.isPast
          ? []
          : eventLinks(event).flatMap((l): BrokenLink[] => {
              const problem = broken.get(l.url);
              return problem ? [{ ...l, problem }] : [];
            }),
        kinds: byEvent.get(event.id)?.kinds ?? [],
        comment: byEvent.get(event.id)?.comment ?? '',
        reports: reportRows
          .filter((r) => r.event_id === event.id)
          .map((r) => ({ id: r.id, message: r.message, createdAt: r.created_at, author: authors.get(r.user_id ?? '') ?? null }))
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

  /** Takes a card out of «Не хватает инфы»: remembers its empty fields and drops an admin's send. */
  async markReviewed(eventId: string, userId: string) {
    const db = this.supabase.client;
    const { data, error } = await db.from('events').select('*').eq('id', eventId).maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundException('Мероприятие не найдено');
    const { missing, optional } = gaps(mapEvent(data as EventRow));
    const saved = await db
      .from('event_reviewed_gaps')
      .upsert({ event_id: eventId, fields: [...missing, ...optional], reviewed_at: new Date().toISOString() });
    if (saved.error) throw saved.error;

    const { kinds, comment } = await this.get(eventId);
    if ((kinds as CheckKind[]).includes('missing')) {
      await this.save(eventId, { kinds: (kinds as CheckKind[]).filter((k) => k !== 'missing'), comment }, userId);
    }
  }

  private async reporters(rows: ReportRow[]) {
    const ids = [...new Set(rows.flatMap((r) => r.user_id ?? []))];
    if (!ids.length) return new Map<string, { id: string; name: string }>();
    const { data, error } = await this.supabase.client
      .from('profiles')
      .select('id, name, last_name, username')
      .in('id', ids);
    if (error) throw error;
    return new Map(
      (data as Reporter[]).map((p) => {
        const full = [p.name, p.last_name].filter(Boolean).join(' ');
        const name = full && p.username ? `${full} (${p.username})` : full || p.username || 'Без имени';
        return [p.id, { id: p.id, name }];
      })
    );
  }

  /** Only of events still on the site: the page shows no others. */
  async countReports() {
    const { count, error } = await this.supabase.client
      .from('event_reports')
      .select('id, events!inner(archived)', { count: 'exact', head: true })
      .eq('events.archived', false);
    if (error) throw error;
    return { count: count ?? 0 };
  }

  /** This admin's switch, and where a notification can reach them. */
  async notifyStatus(userId: string) {
    const db = this.supabase.client;
    const [settings, devices, telegram] = await Promise.all([
      db.from('push_settings').select('reports').eq('user_id', userId).maybeSingle(),
      db.from('push_subscriptions').select('id').eq('user_id', userId).limit(1),
      db.from('telegram_links').select('user_id').eq('user_id', userId).limit(1)
    ]);
    const error = settings.error ?? devices.error ?? telegram.error;
    if (error) throw error;
    return {
      on: (settings.data?.reports as boolean | undefined) ?? true,
      push: devices.data!.length > 0,
      telegram: telegram.data!.length > 0
    };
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
