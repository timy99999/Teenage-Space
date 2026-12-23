import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BISHKEK_UTC_OFFSET_MS, todayInBishkek } from '../common/bishkek';
import { EventRow, mapEvent } from '../common/mappers';
import { QUIET_FROM_HOUR } from '../common/quiet-hours';
import { ageFrom, matchEvent } from '../recommendations/matcher';
import { SupabaseService } from '../supabase/supabase.service';
import { deadlineMessage, EventRef, PushPayload, recommendationMessage, tomorrowMessage } from './messages';
import { PushKind, PushService, QueueItem } from './push.service';

interface Recipient {
  user_id: string;
  birth_date: string | null;
  interests: string[] | null;
  deadlines: boolean;
  events: boolean;
  recommendations: boolean;
}

const DEADLINE_HOUR = 9;
const DEADLINE_DAYS = [3, 1];
const RECOMMENDATION_HOUR = 17;
const TOMORROW_HOUR = 18;
// Time for an admin to fix a typo or add the themes before anyone is notified.
const SETTLE_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = 1000;

/** The moment it is `hour` o'clock in Bishkek on `day` (YYYY-MM-DD). */
export function bishkekTime(day: string, hour: number): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + hour * 60 * 60 * 1000 - BISHKEK_UTC_OFFSET_MS);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Decides what to notify about, once a day per kind, and puts it in push_queue.
 *
 * Checked every few minutes rather than fired at the exact time, because a deploy may
 * have the server down at 09:00 sharp. Repeats are harmless: the dedupe keys carry the
 * day, and only what was in place by the scheduled hour counts, so nobody is reminded of
 * something they added a minute ago.
 */
@Injectable()
export class PushPlanner {
  private readonly logger = new Logger(PushPlanner.name);
  /** kind -> the day already planned by this process. */
  private readonly done = new Map<PushKind, string>();
  private running = false;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly push: PushService
  ) {}

  @Cron('*/5 * * * *')
  run() {
    return this.plan(Date.now());
  }

  async plan(now: number) {
    if (this.running || !this.push.available) return;
    this.running = true;
    try {
      const today = todayInBishkek(now);
      const hour = new Date(now + BISHKEK_UTC_OFFSET_MS).getUTCHours();
      if (hour >= QUIET_FROM_HOUR) return;
      await this.once('deadlines', today, hour >= DEADLINE_HOUR, () => this.deadlines(today));
      await this.once('recommendations', today, hour >= RECOMMENDATION_HOUR, () => this.recommendations(today));
      await this.once('events', today, hour >= TOMORROW_HOUR, () => this.tomorrow(today));
    } finally {
      this.running = false;
    }
  }

  private async once(kind: PushKind, today: string, due: boolean, plan: () => Promise<QueueItem[]>) {
    if (!due || this.done.get(kind) === today) return;
    try {
      const items = await plan();
      await this.push.enqueue(items);
      this.done.set(kind, today);
      if (items.length) this.logger.log(`Queued ${items.length} "${kind}" notification(s)`);
    } catch (err) {
      // Left undone, so the next run tries again; the other kinds still get their turn.
      this.logger.error(`Planning "${kind}" notifications failed`, err);
    }
  }

  private async deadlines(today: string): Promise<QueueItem[]> {
    const wanted = new Set((await this.recipients('deadlines')).map((r) => r.user_id));
    if (!wanted.size) return [];
    const addedBefore = bishkekTime(today, DEADLINE_HOUR);

    const items: QueueItem[] = [];
    for (const days of DEADLINE_DAYS) {
      const { data, error } = await this.supabase.client
        .from('events')
        .select('id, title')
        .eq('deadline_date', addDays(today, days))
        .eq('archived', false)
        .eq('is_past', false)
        .order('title');
      if (error) throw error;
      const events = (data ?? []) as EventRef[];
      const [favorites, calendar] = await Promise.all([
        this.savedBy('favorites', events, addedBefore),
        this.savedBy('calendar_events', events, addedBefore)
      ]);
      for (const userId of new Set([...favorites.keys(), ...calendar.keys()])) {
        if (!wanted.has(userId)) continue;
        const theirs = events.filter((e) => favorites.get(userId)?.has(e.id) || calendar.get(userId)?.has(e.id));
        items.push(this.item(userId, 'deadlines', `${today}:${days}`, deadlineMessage(theirs, days), today));
      }
    }
    return items;
  }

  private async tomorrow(today: string): Promise<QueueItem[]> {
    const recipients = await this.recipients('events');
    if (!recipients.length) return [];
    const day = addDays(today, 1);
    const addedBefore = bishkekTime(today, TOMORROW_HOUR);

    const { data, error } = await this.supabase.client.from('events').select('id, title').eq('event_date', day).order('title');
    if (error) throw error;
    const events = (data ?? []) as EventRef[];
    const calendar = await this.savedBy('calendar_events', events, addedBefore);

    const own = new Map<string, number>();
    const entries = await this.all<{ user_id: string }>((from, to) =>
      this.supabase.client
        .from('personal_events')
        .select('user_id')
        .eq('day', day)
        .lt('created_at', addedBefore.toISOString())
        .order('id')
        .range(from, to)
    );
    for (const e of entries) own.set(e.user_id, (own.get(e.user_id) ?? 0) + 1);

    return recipients.flatMap(({ user_id }) => {
      const theirs = events.filter((e) => calendar.get(user_id)?.has(e.id));
      const ownCount = own.get(user_id) ?? 0;
      if (!theirs.length && !ownCount) return [];
      return [this.item(user_id, 'events', today, tomorrowMessage(theirs, ownCount), today)];
    });
  }

  /** One digest a day of what was published since the previous one. */
  private async recommendations(today: string): Promise<QueueItem[]> {
    const recipients = (await this.recipients('recommendations')).filter((r) => r.interests?.length);
    if (!recipients.length) return [];
    const until = bishkekTime(today, RECOMMENDATION_HOUR).getTime() - SETTLE_MS;

    const { data, error } = await this.supabase.client
      .from('events')
      .select('*')
      .eq('archived', false)
      .eq('is_past', false)
      .gte('created_at', new Date(until - DAY_MS).toISOString())
      .lt('created_at', new Date(until).toISOString())
      .order('created_at', { ascending: false });
    if (error) throw error;
    const events = ((data ?? []) as EventRow[]).map(mapEvent).filter((e) => !e.deadlineDate || e.deadlineDate >= today);

    return recipients.flatMap((r) => {
      const person = { interests: r.interests ?? [], age: ageFrom(r.birth_date) };
      const theirs = events
        .flatMap((event) => {
          const match = matchEvent(event, person);
          return match ? [{ event, score: match.score }] : [];
        })
        .sort((a, b) => b.score - a.score)
        .map((hit) => hit.event);
      return theirs.length
        ? [this.item(r.user_id, 'recommendations', today, recommendationMessage(theirs), addDays(today, 1))]
        : [];
    });
  }

  /** `until` is the last day it still makes sense to deliver it. */
  private item(userId: string, kind: PushKind, key: string, payload: PushPayload, until: string): QueueItem {
    return {
      user_id: userId,
      kind,
      payload,
      dedupe_key: `${kind}:${key}:${userId}`,
      expires_at: bishkekTime(until, 24).toISOString()
    };
  }

  private async recipients(kind: 'deadlines' | 'events' | 'recommendations'): Promise<Recipient[]> {
    return this.all<Recipient>((from, to) =>
      this.supabase.client
        .from('push_recipients')
        .select('user_id, birth_date, interests, deadlines, events, recommendations')
        .eq(kind, true)
        .order('user_id')
        .range(from, to)
    );
  }

  /** user -> which of these events they had saved by then. */
  private async savedBy(
    table: 'favorites' | 'calendar_events',
    events: EventRef[],
    before: Date
  ): Promise<Map<string, Set<string>>> {
    const byUser = new Map<string, Set<string>>();
    if (!events.length) return byUser;
    const rows = await this.all<{ user_id: string; event_id: string }>((from, to) =>
      this.supabase.client
        .from(table)
        .select('user_id, event_id')
        .in(
          'event_id',
          events.map((e) => e.id)
        )
        .lt('created_at', before.toISOString())
        .order('user_id')
        .order('event_id')
        .range(from, to)
    );
    for (const r of rows) byUser.set(r.user_id, (byUser.get(r.user_id) ?? new Set()).add(r.event_id));
    return byUser;
  }

  /** PostgREST returns at most 1000 rows at a time. */
  private async all<T>(
    page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await page(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...((data ?? []) as T[]));
      if ((data?.length ?? 0) < PAGE) return rows;
    }
  }
}
