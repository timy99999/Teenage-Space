import { addDays, bishkekTime, todayInBishkek } from '../common/bishkek';

// Days are 'YYYY-MM-DD' and times 'HH:MM' strings, both in Bishkek.

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Schedule {
  day: string | null;
  startTime: string | null;
  deadlineDay: string | null;
  deadlineTime: string | null;
  repeat: Repeat;
  /** ISO weekdays, 1 = Monday; weekly tasks only. */
  weekdays: number[];
  repeatUntil: string | null;
}

/** Either so many minutes before the time of the task, or at a time of day so many days
 *  before it. */
export interface Reminder {
  anchor: 'day' | 'deadline';
  minutesBefore?: number;
  daysBefore?: number;
  time?: string;
}

export interface Fire {
  /** Day of the task it is about. */
  day: string | null;
  at: number;
}

const MINUTE_MS = 60_000;
/** Longer than any gap between two occurrences plus the earliest reminder. */
const SCAN_DAYS = 100;

export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

function daysInMonth(day: string): number {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Whether a repeating task falls on the day. One planned for the 31st falls on the last
 *  day of a shorter month. */
export function occursOn(task: Schedule, day: string): boolean {
  if (!task.day || day < task.day || (task.repeatUntil && day > task.repeatUntil)) return false;
  switch (task.repeat) {
    case 'daily':
      return true;
    case 'weekly':
      return task.weekdays.includes(weekdayOf(day));
    case 'monthly':
      return Number(day.slice(8)) === Math.min(Number(task.day.slice(8)), daysInMonth(day));
    default:
      return day === task.day;
  }
}

function moment(day: string, time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return bishkekTime(day, 0).getTime() + (hours * 60 + minutes) * MINUTE_MS;
}

/** When the reminder goes off for the occurrence on `day`; null if the task lacks the date
 *  or time it counts from. */
export function reminderAt(task: Schedule, reminder: Reminder, day: string | null): number | null {
  const base = reminder.anchor === 'day' ? day : task.deadlineDay;
  if (!base) return null;
  if (reminder.minutesBefore !== undefined) {
    const time = reminder.anchor === 'day' ? task.startTime : task.deadlineTime;
    return time ? moment(base, time) - reminder.minutesBefore * MINUTE_MS : null;
  }
  return reminder.time ? moment(addDays(base, -(reminder.daysBefore ?? 0)), reminder.time) : null;
}

/** The first time after `after` the reminder goes off, passing over days in `closed`:
 *  those already done or called off. */
export function nextFire(task: Schedule, reminder: Reminder, after: number, closed: ReadonlySet<string>): Fire | null {
  if (task.repeat === 'none') {
    const at = reminderAt(task, reminder, task.day);
    return at !== null && at > after ? { day: task.day, at } : null;
  }
  if (!task.day) return null;
  // A reminder never comes later than the day it is about.
  const now = todayInBishkek(after);
  const from = task.day > now ? task.day : now;
  for (let i = 0; i < SCAN_DAYS; i += 1) {
    const day = addDays(from, i);
    if (task.repeatUntil && day > task.repeatUntil) return null;
    if (closed.has(day) || !occursOn(task, day)) continue;
    const at = reminderAt(task, reminder, day);
    if (at !== null && at > after) return { day, at };
  }
  return null;
}
