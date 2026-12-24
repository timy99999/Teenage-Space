import type { EventItem, PersonalEvent } from '../types';
import type { Task } from './planner';

// Calendar days are plain 'YYYY-MM-DD' strings throughout: they sort and compare as text,
// and never pass through a local-time Date, which would shift the day in other time zones.

export type EntryKind = 'date' | 'deadline';

interface EntrySpan {
  start: string;
  end: string;
}
export type CalendarEntry = EntrySpan &
  (
    | { kind: EntryKind; event: EventItem }
    | { kind: 'own'; event: PersonalEvent }
    | { kind: 'task'; event: Task }
    | { kind: 'taskDeadline'; event: Task }
  );

const KIND_ORDER = { own: 0, task: 1, date: 2, taskDeadline: 3, deadline: 3 };

/** The part of an entry that falls inside one week row. */
export interface WeekBar {
  entry: CalendarEntry;
  /** First and last column, 0 = Monday. */
  from: number;
  to: number;
  lane: number;
  /** The entry carries on beyond this row. */
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface YearMonth {
  year: number;
  /** 1–12 */
  month: number;
}

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

function toDay(value: string | null | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

export function dayParts(day: string): { year: number; month: number; date: number } {
  const [year, month, date] = day.split('-').map(Number);
  return { year, month, date };
}

export function shiftMonth({ year, month }: YearMonth, by: number): YearMonth {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** The month as Monday-first weeks, padded with the neighbouring months' days. */
export function monthWeeks({ year, month }: YearMonth): string[][] {
  const first = Date.UTC(year, month - 1, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const rows = Math.ceil((lead + daysInMonth) / 7);
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: 7 }, (_, col) => {
      const d = new Date(first + (row * 7 + col - lead) * DAY_MS);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    })
  );
}

/** Up to two entries per event, when it happens and when registration closes, plus the
 *  user's own entries and tasks. Repeating tasks are left out: they would fill every cell. */
export function calendarEntries(events: EventItem[], own: PersonalEvent[] = [], tasks: Task[] = []): CalendarEntry[] {
  const entries: CalendarEntry[] = own
    .map((event) => ({ event, kind: 'own' as const, start: event.day, end: event.day }))
    .sort((a, b) => (a.event.time ?? '').localeCompare(b.event.time ?? ''));
  const fromPlanner = tasks
    .filter((t) => t.repeat === 'none')
    .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99') || a.priority - b.priority)
    .flatMap((event) => {
      const out: CalendarEntry[] = [];
      const { day, deadlineDay } = event;
      if (day) out.push({ event, kind: 'task', start: day, end: day });
      if (deadlineDay && deadlineDay !== day) out.push({ event, kind: 'taskDeadline', start: deadlineDay, end: deadlineDay });
      return out;
    });
  const fromCatalogue = events.flatMap((event) => {
    const out: CalendarEntry[] = [];
    const start = toDay(event.eventDate);
    if (start) {
      const end = toDay(event.eventDateEnd);
      out.push({ event, kind: 'date', start, end: end && end > start ? end : start });
    }
    const deadline = toDay(event.deadlineDate);
    if (deadline) out.push({ event, kind: 'deadline', start: deadline, end: deadline });
    return out;
  });
  // Within a day: longer entries first, so a multi-day bar keeps the top line, then the
  // user's own (already by time) and event dates before deadlines, so it is a deadline
  // that ends up behind "+N".
  return [...entries, ...fromPlanner, ...fromCatalogue].sort(
    (a, b) =>
      a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  );
}

export function isUndated(event: EventItem): boolean {
  return !toDay(event.eventDate) && !toDay(event.deadlineDate);
}

export function entriesOn(entries: CalendarEntry[], day: string): CalendarEntry[] {
  return entries.filter((e) => e.start <= day && day <= e.end);
}

/** Places a week's entries on lanes so that overlapping ones never share a line. */
export function layoutWeek(week: string[], entries: CalendarEntry[]): WeekBar[] {
  const first = week[0];
  const last = week[6];
  const laneEnds: number[] = [];
  return entries
    .filter((e) => e.start <= last && e.end >= first)
    .map((entry) => {
      const from = entry.start <= first ? 0 : week.indexOf(entry.start);
      const to = entry.end >= last ? 6 : week.indexOf(entry.end);
      let lane = laneEnds.findIndex((end) => end < from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = to;
      return { entry, from, to, lane, continuesBefore: entry.start < first, continuesAfter: entry.end > last };
    });
}
