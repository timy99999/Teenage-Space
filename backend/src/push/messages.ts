/** What a notification says and where it leads. Texts show on a locked screen, so what
 *  people write in their own calendar or habit tracker must never get in here. Titles of
 *  planner tasks are the exception: a reminder is useless without one, and the page says so. */
export interface PushPayload {
  title: string;
  body: string;
  /** Path on the site. */
  url: string;
}

export interface EventRef {
  id: string;
  title: string;
}

const LISTED = 3;

export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  return units >= 2 && units <= 4 ? few : many;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const eventUrl = (event: EventRef) => `/opportunities/event/${encodeURIComponent(event.id)}`;

function titles(events: EventRef[]): string {
  if (events.length === 1) return clip(events[0].title, 120);
  const listed = events.slice(0, LISTED).map((e) => clip(e.title, 50));
  const rest = events.length - listed.length;
  return listed.join(', ') + (rest > 0 ? ` и ещё ${rest}` : '');
}

export function deadlineMessage(events: EventRef[], daysLeft: number): PushPayload {
  const when = daysLeft === 1 ? 'Завтра' : `Через ${daysLeft} ${plural(daysLeft, 'день', 'дня', 'дней')}`;
  const n = events.length;
  return {
    title: n === 1 ? `${when} дедлайн` : `${when} дедлайн у ${n} ${plural(n, 'мероприятия', 'мероприятий', 'мероприятий')}`,
    body: titles(events),
    url: n === 1 ? eventUrl(events[0]) : '/cabinet/calendar'
  };
}

/** `own` is how many entries of their own the person has that day. */
export function tomorrowMessage(events: EventRef[], own: number): PushPayload {
  if (!events.length) {
    return {
      title: 'Напоминание на завтра',
      body:
        own === 1
          ? 'Завтра у вас событие в календаре'
          : `Завтра у вас ${own} ${plural(own, 'событие', 'события', 'событий')} в календаре`,
      url: '/cabinet/calendar'
    };
  }
  const total = events.length + own;
  return {
    title: total === 1 ? 'Завтра мероприятие' : `Завтра у вас ${total} ${plural(total, 'событие', 'события', 'событий')}`,
    body: titles(events) + (own ? ' и ваши записи в календаре' : ''),
    url: total === 1 ? eventUrl(events[0]) : '/cabinet/calendar'
  };
}

export function recommendationMessage(events: EventRef[]): PushPayload {
  const n = events.length;
  return {
    title:
      n === 1
        ? 'Новое мероприятие для вас'
        : `${n} ${plural(n, 'новое мероприятие', 'новых мероприятия', 'новых мероприятий')} для вас`,
    body: titles(events),
    url: n === 1 ? eventUrl(events[0]) : '/opportunities'
  };
}

/** Says nothing of which habits they are. */
export function habitsMessage(): PushPayload {
  return { title: 'Трекер привычек', body: 'Сегодня отмечено не всё. Заполните таблицу за день', url: '/cabinet/habits' };
}

/** `when` is «Сегодня в 18:00» or «Дедлайн завтра». */
export function taskMessage(title: string, when: string): PushPayload {
  return { title: clip(title, 100), body: when || 'Напоминание о задаче', url: '/cabinet/planner' };
}

/** The plan of the day; `items` are titles of tasks, some with a time in front. */
export function agendaMessage(items: string[], overdue: number): PushPayload {
  const late = overdue ? `Просрочено: ${overdue}` : '';
  return {
    title: items.length ? `План на сегодня: ${plural(items.length, 'задача', 'задачи', 'задач')}` : 'План на сегодня',
    body: clip([items.join(', '), late].filter(Boolean).join('. '), 180),
    url: '/cabinet/planner'
  };
}

/** For admins. Who wrote it is left to the page: the text shows on a locked screen. */
export function reportMessage(title: string, message: string): PushPayload {
  return {
    title: 'Сообщение об ошибке',
    body: `«${clip(title.trim(), 60)}»: ${clip(message, 120)}`,
    url: '/admin?tab=checks'
  };
}

export function submissionMessage(title: string, publishedEventId: string | null): PushPayload {
  return publishedEventId
    ? {
        title: 'Заявка одобрена',
        body: `«${clip(title, 100)}» теперь на сайте`,
        url: eventUrl({ id: publishedEventId, title })
      }
    : { title: 'Заявка отклонена', body: `«${clip(title, 100)}» не прошла проверку`, url: '/profile' };
}
