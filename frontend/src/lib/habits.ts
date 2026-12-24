import { MONTHS } from '../data/constants';
import { dayParts } from './calendar';

// Days are 'YYYY-MM-DD' strings, as in lib/calendar.ts.

export interface Habit {
  id: string;
  title: string;
  /** ISO weekdays, 1 = Monday; all seven = every day. */
  weekdays: number[];
  startDay: string;
  /** 1–7, see --ts-habit-N; null = by the place in the list. */
  color?: number | null;
}

export type Remind = 'off' | 'bot' | 'push';

/** Shape of GET /api/habits. */
export interface HabitData {
  /** In Bishkek, whatever the device's clock says. */
  today: string;
  /** Blanks up to this day count as missed: «Сохранить» was pressed after it. */
  settledThrough: string | null;
  remind: Remind;
  habits: Habit[];
  marks: { habitId: string; day: string }[];
  /** Days off. */
  skips?: string[];
}

/** What the state of a cell depends on besides the habit itself. */
export interface TrackerState {
  today: string;
  settledThrough: string | null;
  marks: Set<string>;
  skips: Set<string>;
}

export const MAX_HABITS = 7;
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
export const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function addDays(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
export const mondayOf = (day: string) => addDays(day, 1 - weekdayOf(day));
/** `count` days in a row, `last` being the last of them. */
export const daysUpTo = (last: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(last, i + 1 - count));
export const todayInBishkek = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

export function dayLabel(day: string): string {
  const { month, date } = dayParts(day);
  return `${date} ${MONTHS[month - 1]}`;
}

export function rangeLabel(first: string, last: string): string {
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return sameMonth ? `${dayParts(first).date}–${dayLabel(last)}` : `${dayLabel(first)} – ${dayLabel(last)}`;
}

/** The first colour not taken yet. */
export const freeColor = (taken: number[]) => EVERY_DAY.find((c) => !taken.includes(c)) ?? 1;

/** Every habit with a colour: its own, or for those made before colours by its place. */
export const withColors = (habits: Habit[]) => habits.map((h, i) => ({ ...h, color: h.color ?? (i % MAX_HABITS) + 1 }));

export const isDaily = (h: Pick<Habit, 'weekdays'>) => h.weekdays.length === 7;

/** Everyday habits first, those with days of their own at the bottom. */
export const inRowOrder = <T extends Habit>(habits: T[]) => [...habits.filter(isDaily), ...habits.filter((h) => !isDaily(h))];

export const markKey = (habitId: string, day: string) => `${habitId}:${day}`;

/** none: not planned for the day · blank: can be marked · missed: red · skipped: a day off · future: not yet */
export type CellState = 'none' | 'done' | 'blank' | 'missed' | 'skipped' | 'future';

export function cellState(
  habit: Habit,
  day: string,
  { today, settledThrough, marks, skips }: TrackerState
): CellState {
  if (day < habit.startDay || !habit.weekdays.includes(weekdayOf(day))) return 'none';
  if (day > today) return 'future';
  if (marks.has(markKey(habit.id, day))) return 'done';
  if (skips.has(day)) return 'skipped';
  return day < today && settledThrough !== null && day <= settledThrough ? 'missed' : 'blank';
}

/** Planned days kept in a row up to now. Days off do not break it, nor does today while it
 *  is still blank. */
export function streak(habit: Habit, at: TrackerState): number {
  let kept = 0;
  for (let day = at.today; day >= habit.startDay; day = addDays(day, -1)) {
    const state = cellState(habit, day, at);
    if (state === 'done') kept += 1;
    else if (state === 'missed' || (state === 'blank' && day < at.today)) break;
  }
  return kept;
}

interface Tally {
  done: number;
  due: number;
}

export interface PeriodStats extends Tally {
  /** Share of the day's habits that were kept, 0–100; null when nothing was due. */
  byDay: (number | null)[];
  /** Blanks on days that are over: neither kept nor saved as missed yet. */
  undecided: number;
  /** The habit missed most often, if any was. */
  weakest: Habit | null;
}

export const percent = ({ done, due }: Tally) => (due ? Math.round((done / due) * 100) : null);

/** Today's blanks are not misses yet, so they lower the bar of the day but not the result
 *  of the period. */
export function periodStats(habits: Habit[], days: string[], at: TrackerState): PeriodStats {
  let done = 0;
  let due = 0;
  let undecided = 0;
  const missedBy = new Map<string, number>();

  const byDay = days.map((day) => {
    const tally: Tally = { done: 0, due: 0 };
    for (const habit of habits) {
      const state = cellState(habit, day, at);
      if (state === 'none' || state === 'future' || state === 'skipped') continue;
      tally.due += 1;
      if (state === 'done') tally.done += 1;
      else if (day < at.today) {
        missedBy.set(habit.id, (missedBy.get(habit.id) ?? 0) + 1);
        if (state === 'blank') undecided += 1;
      }
    }
    done += tally.done;
    due += day < at.today ? tally.due : tally.done;
    return percent(tally);
  });

  const weakest = habits.reduce<Habit | null>((worst, h) => {
    const n = missedBy.get(h.id) ?? 0;
    return n > (worst ? missedBy.get(worst.id) ?? 0 : 0) ? h : worst;
  }, null);
  return { done, due, byDay, undecided, weakest };
}

/** The words under the chart. `previous` is the result of the same number of days before, in percent. */
export function verdict(stats: PeriodStats, previous: number | null): { title: string; text: string } {
  if (stats.undecided) {
    return {
      title: 'Есть неотмеченные дни',
      text: 'Отметьте, что получилось, и нажмите «Сохранить»: остальное станет красным, и мы подведём итог.'
    };
  }
  const result = percent(stats);
  if (result === null) return { title: 'Всё впереди', text: 'Отметьте первую привычку, и здесь появится результат.' };
  if (result === 100) return { title: 'Хорошая работа!', text: 'Вы ни разу не пропустили ни одну привычку.' };

  const weakest = stats.weakest ? ` Чаще всего пропускали: «${stats.weakest.title}».` : '';
  const better = previous !== null && result > previous ? ` Это лучше предыдущего периода на ${result - previous} п. п.` : '';
  if (result >= 70) return { title: 'Отличный результат!', text: `Почти всё получилось.${better}${weakest}` };
  if (result >= 40) return { title: 'Неплохо, продолжайте', text: `Больше отметок — крепче привычка.${better}${weakest}` };
  return {
    title: 'Начните с малого',
    text: `Сосредоточьтесь на одной-двух привычках, остальные подождут.${better}${weakest}`
  };
}
