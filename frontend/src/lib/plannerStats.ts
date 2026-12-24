import { addDays, mondayOf } from './habits';
import { dayKey, occursOn, repeats, type DayStatus, type FocusEntry, type Priority, type Task } from './planner';

export type Period = 'week' | 'month';

export const periodStart = (period: Period, day: string) => (period === 'week' ? mondayOf(day) : `${day.slice(0, 7)}-01`);

export function periodDays(period: Period, start: string): string[] {
  const [year, month] = start.split('-').map(Number);
  const length = period === 'week' ? 7 : new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length }, (_, i) => addDays(start, i));
}

/** The start of the period `by` periods away. */
export function shiftPeriod(period: Period, start: string, by: 1 | -1): string {
  if (period === 'week') return addDays(start, 7 * by);
  return periodStart('month', by === 1 ? addDays(start, 31) : addDays(start, -1));
}

export interface PlannerStats {
  done: number;
  byDay: { day: string; count: number }[];
  byPriority: Record<Priority, number>;
  /** Share of what was due by now and was done in time, 0–100; null when nothing was due. */
  onTime: number | null;
  /** The day most was done on, if anything was. */
  best: { day: string; count: number } | null;
  minutes: number;
}

/** Repeating tasks count for every day they are done on. A task is in time when done no
 *  later than its deadline or, without one, its day; today's open ones are not late yet. */
export function plannerStats(
  tasks: Task[],
  marks: Map<string, DayStatus>,
  focus: FocusEntry[],
  days: string[],
  today: string
): PlannerStats {
  const first = days[0];
  const last = days[days.length - 1];
  const within = (day: string | null): day is string => !!day && day >= first && day <= last;
  const counts = new Map(days.map((d) => [d, 0]));
  const byPriority: Record<Priority, number> = { 1: 0, 2: 0, 3: 0 };
  let done = 0;
  let due = 0;
  let inTime = 0;

  const count = (day: string, priority: Priority) => {
    counts.set(day, counts.get(day)! + 1);
    byPriority[priority] += 1;
    done += 1;
  };

  for (const task of tasks) {
    if (repeats(task)) {
      for (const day of days) {
        if (day > today) break;
        const mark = marks.get(dayKey(task.id, day));
        if (mark === 'done') count(day, task.priority);
        if (mark === 'skipped' || !occursOn(task, day) || (day === today && mark !== 'done')) continue;
        due += 1;
        if (mark === 'done') inTime += 1;
      }
      continue;
    }
    if (within(task.doneDay)) count(task.doneDay, task.priority);
    const dueDay = task.deadlineDay ?? task.day;
    if (!within(dueDay) || (!task.doneDay && dueDay >= today)) continue;
    due += 1;
    if (task.doneDay && task.doneDay <= dueDay) inTime += 1;
  }

  const byDay = days.map((day) => ({ day, count: counts.get(day)! }));
  const best = byDay.reduce((a, b) => (b.count > a.count ? b : a));
  return {
    done,
    byDay,
    byPriority,
    onTime: due ? Math.round((inTime / due) * 100) : null,
    best: best.count ? best : null,
    minutes: focus.filter((f) => within(f.day)).reduce((sum, f) => sum + f.minutes, 0)
  };
}

export function minutesLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} ч`, (rest || !hours) && `${rest} мин`].filter(Boolean).join(' ');
}
