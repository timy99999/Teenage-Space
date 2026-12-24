import { plural } from '../data/constants';
import { addDays, dayLabel, WEEKDAYS_SHORT, weekdayOf } from './habits';

// Days are 'YYYY-MM-DD' and times 'HH:MM' strings, both in Bishkek.

export type Priority = 1 | 2 | 3;
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

/** Either so many minutes before the time of the task or of its deadline, or at a time of
 *  day so many days before. */
export type TaskReminder = { anchor: 'day' | 'deadline' } & (
  | { minutesBefore: number; daysBefore?: undefined; time?: undefined }
  | { daysBefore: number; time: string; minutesBefore?: undefined }
);

export interface TaskDraft {
  title: string;
  notes: string;
  /** When it is going to be done; null = some day. For a repeating task, its first day. */
  day: string | null;
  startTime: string | null;
  deadlineDay: string | null;
  deadlineTime: string | null;
  priority: Priority;
  repeat: Repeat;
  /** ISO weekdays, 1 = Monday; weekly tasks only. */
  weekdays: number[];
  repeatUntil: string | null;
  subtasks: { title: string; done: boolean }[];
  reminders: TaskReminder[];
  /** The catalogue event it prepares for. */
  eventId?: string | null;
}

export interface Task extends TaskDraft {
  id: string;
  /** Null for repeating tasks, which are marked day by day. */
  doneAt: string | null;
  doneDay: string | null;
}

export interface PlannerSettings {
  remindBot: boolean;
  remindPush: boolean;
  /** Show the class schedule. */
  lessonsOn: boolean;
  /** When the plan of the day is sent; null = never. */
  morningTime: string | null;
}

export interface Goal {
  id: string;
  title: string;
  period: 'week' | 'month';
  /** Monday or the 1st. */
  startDay: string;
  done: boolean;
}

export interface Lesson {
  id: string;
  title: string;
  /** ISO weekday, 1 = Monday. */
  weekday: number;
  startTime: string;
  endTime: string;
  room: string;
}

/** A finished pomodoro. */
export interface FocusEntry {
  taskId: string | null;
  minutes: number;
  day: string;
}

export type DayStatus = 'done' | 'skipped';

/** Shape of GET /api/planner. */
export interface PlannerData {
  today: string;
  /** Finished tasks and marks are loaded from this day on. */
  from: string;
  settings: PlannerSettings;
  tasks: Task[];
  days: { taskId: string; day: string; status: DayStatus }[];
  goals: Goal[];
  lessons: Lesson[];
  focus: FocusEntry[];
}

/** A task as it stands on one day. */
export interface DayTask {
  task: Task;
  /** The day it is shown on; for a repeating task, the one to mark. */
  day: string;
  done: boolean;
  /** Listed because it is due on this day, although it is planned for no day at all. */
  deadlineOnly: boolean;
}

export const MAX_REMINDERS = 3;
export const MAX_SUBTASKS = 20;
export const PRIORITIES: { key: Priority; label: string }[] = [
  { key: 1, label: 'Высокий' },
  { key: 2, label: 'Средний' },
  { key: 3, label: 'Низкий' }
];
/** Theme colours, so they stay readable in both themes. */
export const PRIORITY_COLOR: Record<Priority, string> = {
  1: 'var(--ts-cat-olympiad)',
  2: 'var(--ts-cat-hackathon)',
  3: 'var(--ts-cat-other)'
};

export const emptyDraft = (day: string | null = null): TaskDraft => ({
  title: '',
  notes: '',
  day,
  startTime: null,
  deadlineDay: null,
  deadlineTime: null,
  priority: 2,
  repeat: 'none',
  weekdays: [],
  repeatUntil: null,
  subtasks: [],
  reminders: []
});

export const dayKey = (taskId: string, day: string) => `${taskId}:${day}`;
export const repeats = (task: Pick<TaskDraft, 'repeat'>) => task.repeat !== 'none';

function daysInMonth(day: string): number {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Same rule as in backend/src/planner/recurrence.ts. */
export function occursOn(task: TaskDraft, day: string): boolean {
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

/** Open before done, then by time with the untimed last, then by priority. */
function inOrder(a: DayTask, b: DayTask): number {
  const time = (t: DayTask) => (t.deadlineOnly ? t.task.deadlineTime : t.task.startTime) ?? '99';
  return Number(a.done) - Number(b.done) || time(a).localeCompare(time(b)) || a.task.priority - b.task.priority;
}

export function tasksOn(tasks: Task[], marks: Map<string, DayStatus>, day: string): DayTask[] {
  return tasks
    .flatMap((task): DayTask[] => {
      if (occursOn(task, day)) {
        const mark = marks.get(dayKey(task.id, day));
        if (repeats(task) && mark === 'skipped') return [];
        return [{ task, day, done: repeats(task) ? mark === 'done' : !!task.doneAt, deadlineOnly: false }];
      }
      return !task.day && task.deadlineDay === day ? [{ task, day, done: !!task.doneAt, deadlineOnly: true }] : [];
    })
    .sort(inOrder);
}

/** Open one-off tasks whose day has gone by. Repeating ones never pile up here. */
export function overdue(tasks: Task[], today: string): Task[] {
  const due = (t: Task) => t.day ?? t.deadlineDay ?? '';
  return tasks
    .filter((t) => !repeats(t) && !t.doneAt && due(t) !== '' && due(t) < today)
    .sort((a, b) => due(a).localeCompare(due(b)) || a.priority - b.priority);
}

/** Finished today although planned for another day or for none. */
export const doneToday = (tasks: Task[], today: string): DayTask[] =>
  tasks
    .filter((t) => t.doneDay === today && t.day !== today && (t.day || t.deadlineDay !== today))
    .map((task) => ({ task, day: today, done: true, deadlineOnly: false }));

/** Open tasks with no day, the nearest deadline first. */
export const undated = (tasks: Task[]) =>
  tasks
    .filter((t) => !t.day && !t.doneAt)
    .sort((a, b) => (a.deadlineDay ?? '9').localeCompare(b.deadlineDay ?? '9') || a.priority - b.priority);

const MANY_DEADLINES = 3;
const MANY_TASKS = 8;
const ON_WEEKDAY = ['в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу', 'в воскресенье'];

/** «в четверг 3 дедлайна» if the day holds too much, else null. `otherDeadlines` are those
 *  of the calendar's events. */
export function overload(
  tasks: Task[],
  marks: Map<string, DayStatus>,
  day: string,
  today: string,
  otherDeadlines = 0
): string | null {
  const deadlines = tasks.filter((t) => !t.doneAt && t.deadlineDay === day).length + otherDeadlines;
  const open = tasksOn(tasks, marks, day).filter((t) => !t.done).length;
  if (deadlines < MANY_DEADLINES && open < MANY_TASKS) return null;
  const near = day > addDays(today, 1) && day < addDays(today, 7);
  const when = near ? ON_WEEKDAY[weekdayOf(day) - 1] : relativeDay(day, today);
  const what = [
    deadlines >= MANY_DEADLINES && plural(deadlines, 'дедлайн', 'дедлайна', 'дедлайнов'),
    open >= MANY_TASKS && plural(open, 'задача', 'задачи', 'задач')
  ].filter(Boolean);
  return `${when} ${what.join(' и ')}`;
}

export function relativeDay(day: string, today: string): string {
  if (day === today) return 'сегодня';
  if (day === addDays(today, 1)) return 'завтра';
  if (day === addDays(today, -1)) return 'вчера';
  return dayLabel(day);
}

export function repeatLabel(task: TaskDraft): string {
  if (task.repeat === 'daily') return 'каждый день';
  if (task.repeat === 'weekly') return task.weekdays.map((d) => WEEKDAYS_SHORT[d - 1].toLowerCase()).join(', ');
  return task.repeat === 'monthly' ? 'каждый месяц' : '';
}

/** Whether the task has the date and the time the reminder counts from. */
export function reminderFits(task: TaskDraft, r: TaskReminder): boolean {
  const day = r.anchor === 'day' ? task.day : task.deadlineDay;
  const time = r.anchor === 'day' ? task.startTime : task.deadlineTime;
  return !!day && (r.minutesBefore === undefined || !!time);
}

/** Whether a reminder of a one-off task would have gone off already. */
export function reminderPassed(task: TaskDraft, r: TaskReminder): boolean {
  if (repeats(task) || !reminderFits(task, r)) return false;
  const day = (r.anchor === 'day' ? task.day : task.deadlineDay)!;
  const at =
    r.minutesBefore !== undefined
      ? Date.parse(`${day}T${r.anchor === 'day' ? task.startTime : task.deadlineTime}:00+06:00`) - r.minutesBefore * 60_000
      : Date.parse(`${addDays(day, -r.daysBefore)}T${r.time}:00+06:00`);
  return at <= Date.now();
}
