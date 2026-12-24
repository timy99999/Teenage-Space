import { MONTHS } from '../data/constants';
import { dayParts } from './calendar';

// Days are 'YYYY-MM-DD' strings, as in lib/calendar.ts.

export interface Habit {
  id: string;
  title: string;
  /** ISO weekdays, 1 = Monday; all seven = every day. */
  weekdays: number[];
  startDay: string;
}

export type Remind = 'off' | 'bot' | 'push';

/** Shape of GET /api/habits. `marks` also cover the week before `monday`. */
export interface HabitWeek {
  /** In Bishkek, whatever the device's clock says. */
  today: string;
  monday: string;
  /** Blanks up to this day count as missed: «Сохранить» was pressed after it. */
  settledThrough: string | null;
  remind: Remind;
  habits: Habit[];
  marks: { habitId: string; day: string }[];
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
export const weekOf = (monday: string) => EVERY_DAY.map((n) => addDays(monday, n - 1));

export function dayLabel(day: string): string {
  const { month, date } = dayParts(day);
  return `${date} ${MONTHS[month - 1]}`;
}

export function weekLabel(monday: string): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return sameMonth ? `${dayParts(monday).date}–${dayLabel(sunday)}` : `${dayLabel(monday)} – ${dayLabel(sunday)}`;
}

export const isDaily = (h: Pick<Habit, 'weekdays'>) => h.weekdays.length === 7;

/** Everyday habits first, those with days of their own in the rightmost columns. */
export const inColumnOrder = (habits: Habit[]) => [...habits.filter(isDaily), ...habits.filter((h) => !isDaily(h))];

export const markKey = (habitId: string, day: string) => `${habitId}:${day}`;

/** none: not planned for the day · blank: can be marked · missed: red · future: not yet */
export type CellState = 'none' | 'done' | 'blank' | 'missed' | 'future';

export function cellState(
  habit: Habit,
  day: string,
  marks: Set<string>,
  { today, settledThrough }: Pick<HabitWeek, 'today' | 'settledThrough'>
): CellState {
  if (day < habit.startDay || !habit.weekdays.includes(weekdayOf(day))) return 'none';
  if (day > today) return 'future';
  if (marks.has(markKey(habit.id, day))) return 'done';
  return day < today && settledThrough !== null && day <= settledThrough ? 'missed' : 'blank';
}

interface Tally {
  done: number;
  due: number;
}

export interface WeekStats extends Tally {
  /** Share of the day's habits that were kept, 0–100; null when nothing was due. */
  byDay: (number | null)[];
  /** Blanks on days that are over: neither kept nor saved as missed yet. */
  undecided: number;
  /** The habit missed most often, if any was. */
  weakest: Habit | null;
}

export const percent = ({ done, due }: Tally) => (due ? Math.round((done / due) * 100) : null);

/** Today's blanks are not misses yet, so they lower the bar of the day but not the result
 *  of the week. */
export function weekStats(
  habits: Habit[],
  monday: string,
  marks: Set<string>,
  at: Pick<HabitWeek, 'today' | 'settledThrough'>
): WeekStats {
  let done = 0;
  let due = 0;
  let undecided = 0;
  const missedBy = new Map<string, number>();

  const byDay = weekOf(monday).map((day) => {
    const tally: Tally = { done: 0, due: 0 };
    for (const habit of habits) {
      const state = cellState(habit, day, marks, at);
      if (state === 'none' || state === 'future') continue;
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

/** The words under the chart. `previous` is the result of the week before, in percent. */
export function verdict(stats: WeekStats, previous: number | null): { title: string; text: string } {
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
  const better = previous !== null && result > previous ? ` Это лучше прошлой недели на ${result - previous} п. п.` : '';
  if (result >= 70) return { title: 'Отличный результат!', text: `Почти всё получилось.${better}${weakest}` };
  if (result >= 40) return { title: 'Неплохо, продолжайте', text: `Больше отметок — крепче привычка.${better}${weakest}` };
  return {
    title: 'Начните с малого',
    text: `Сосредоточьтесь на одной-двух привычках, остальные подождут.${better}${weakest}`
  };
}
