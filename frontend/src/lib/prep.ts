import type { EventItem } from '../types';
import { addDays } from './habits';
import { emptyDraft, type TaskDraft } from './planner';

export interface PrepStep {
  title: string;
  day: string | null;
  /** Has to be ready by the end of registration. */
  deadlineDay: string | null;
}

/** What preparing for an event of the category takes besides reading the rules and applying. */
const BY_CATEGORY: Record<string, string[]> = {
  olympiad: ['Решить задания прошлых лет'],
  hackathon: ['Собрать команду'],
  contest: ['Подготовить работу'],
  summer: ['Собрать документы', 'Написать мотивационное письмо'],
  internship: ['Составить резюме', 'Написать мотивационное письмо'],
  volunteering: ['Уточнить обязанности и время']
};
const DAY_MS = 86_400_000;
const isDay = (value: string | null | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}/.test(value);

/** `count` days spread evenly over from…to, the last of them being `to`. */
function spread(from: string, to: string, count: number): string[] {
  const span = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS));
  return Array.from({ length: count }, (_, i) => addDays(from, Math.round((span * (i + 1)) / count)));
}

const dayBefore = (day: string, today: string) => (day > today ? addDays(day, -1) : today);

export function prepSteps(event: EventItem, today: string): PrepStep[] {
  const deadline = isDay(event.deadlineDate) && event.deadlineDate.slice(0, 10) >= today ? event.deadlineDate.slice(0, 10) : null;
  const start = isDay(event.eventDate) && event.eventDate.slice(0, 10) >= today ? event.eventDate.slice(0, 10) : null;
  const own = BY_CATEGORY[event.categories[0] ?? event.category] ?? [];

  const steps: PrepStep[] = [];
  if (deadline || !start) {
    const titles = ['Прочитать условия', ...own, 'Отправить заявку'];
    const days = deadline ? spread(today, dayBefore(deadline, today), titles.length) : null;
    titles.forEach((title, i) =>
      steps.push({ title, day: days?.[i] ?? null, deadlineDay: i === titles.length - 1 ? deadline : null })
    );
  }
  if (start) {
    const titles = [...(steps.length ? [] : own), 'Подготовиться к участию', 'Проверить время, место и что взять с собой'];
    const from = deadline && deadline > today ? deadline : today;
    const days = spread(from < start ? from : today, dayBefore(start, today), titles.length);
    titles.forEach((title, i) => steps.push({ title, day: days[i], deadlineDay: null }));
  }
  return steps;
}

export const prepDraft = (step: PrepStep, event: EventItem): TaskDraft => ({
  ...emptyDraft(step.day),
  title: `${step.title}: ${event.title.trim()}`.slice(0, 120).trim(),
  deadlineDay: step.deadlineDay,
  eventId: event.id
});
