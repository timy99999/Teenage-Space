import type { CSSProperties } from 'react';
import type { CategoryDef, EventMode, InternshipPay, InternshipPlace, VolunteerKind } from '../types';

export const CATS: CategoryDef[] = [
  { key: 'volunteering', label: 'Волонтёрство' },
  { key: 'social', label: 'Социальные проекты' },
  { key: 'eduevent', label: 'Образовательные мероприятия' },
  { key: 'contest', label: 'Конкурсы' },
  { key: 'hackathon', label: 'Хакатоны' },
  { key: 'olympiad', label: 'Олимпиады' },
  { key: 'summer', label: 'Летние программы' },
  { key: 'internship', label: 'Стажировки' },
  { key: 'other', label: 'Другое' }
];

/** Sets --cat to the category's colour (tokens --ts-cat-* in theme.css) for a subtree. */
export function categoryColor(key: string): CSSProperties {
  const known = CATS.some((c) => c.key === key) ? key : 'other';
  return { '--cat': `var(--ts-cat-${known})` } as CSSProperties;
}

/** The same for a colour the user picked: any is allowed, so the text on top of it is
 *  whichever of black and white contrasts more (always at least 4.5:1). */
export function customColor(hex: string): CSSProperties {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return { '--cat': hex, '--ts-cat-fg': luminance > 0.179 ? '#000000' : '#ffffff' } as CSSProperties;
}

// "Другое" не отображается как своя вкладка/фильтр — такие мероприятия видны только в общей сетке.
export const NAV_CATS: CategoryDef[] = CATS.filter((c) => c.key !== 'other');

/** One vocabulary for both user interests and event themes. The keys mirror
 *  backend/src/common/interests.ts and bot/bars/vocab.py — CI checks they agree. */
export const INTERESTS: CategoryDef[] = [
  { key: 'volunteering', label: 'Волонтёрство и благотворительность' },
  { key: 'eco', label: 'Экология и защита природы' },
  { key: 'business', label: 'Предпринимательство и бизнес' },
  { key: 'it', label: 'IT и программирование' },
  { key: 'ai', label: 'Искусственный интеллект' },
  { key: 'media', label: 'Медиа и SMM' },
  { key: 'design', label: 'Дизайн и творчество' },
  { key: 'science', label: 'Наука и исследования' },
  { key: 'mun', label: 'Международные отношения и Модель ООН' },
  { key: 'speaking', label: 'Публичные выступления и ораторское мастерство' },
  { key: 'exchange', label: 'Международные обмены' },
  { key: 'summer', label: 'Летние программы' },
  { key: 'projects', label: 'Проектная деятельность' },
  { key: 'innovation', label: 'Инновации и технологии' },
  { key: 'social_startups', label: 'Стартапы и социальное предпринимательство' },
  { key: 'cybersecurity', label: 'Кибербезопасность' },
  { key: 'essay', label: 'Эссе и писательское мастерство' },
  { key: 'admission', label: 'Поступление за границу' }
];

export function interestLabel(key: string): string {
  return INTERESTS.find((i) => i.key === key)?.label ?? key;
}

/** Short theme chips for the catalogue's filter panel. Each covers one or more
 *  interests; interests without a chip are deliberately absent to keep it compact. */
export const THEME_FILTERS: (CategoryDef & { themes: string[] })[] = [
  { key: 'it', label: 'IT и AI', themes: ['it', 'ai', 'cybersecurity'] },
  { key: 'eco', label: 'Экология', themes: ['eco'] },
  { key: 'mun', label: 'MUN', themes: ['mun'] },
  { key: 'debate', label: 'Дебаты', themes: ['speaking'] },
  { key: 'essay', label: 'Эссе', themes: ['essay'] },
  { key: 'media', label: 'Медиа', themes: ['media'] }
];

/** Internships only: the catalog filter and the choice in the post form. */
export const INTERNSHIP_PLACES: { key: InternshipPlace; label: string }[] = [
  { key: 'bishkek', label: 'В Бишкеке' },
  { key: 'abroad', label: 'За границей' }
];

/** Same two places as INTERNSHIP_PLACES. */
export const INTERNSHIP_PAYS: { key: InternshipPay; label: string }[] = [
  { key: 'paid', label: 'Оплачиваемые' },
  { key: 'unpaid', label: 'Неоплачиваемые' }
];

/** Volunteering only, in the same two places. `event` = a single event, not for long. */
export const VOLUNTEER_KINDS: { key: VolunteerKind; label: string }[] = [
  { key: 'team', label: 'Набор в команду' },
  { key: 'event', label: 'На ивент' }
];

/** Where an event takes place. Several at once = hybrid. */
export const EVENT_MODES: { key: EventMode; label: string }[] = [
  { key: 'online', label: 'Онлайн' },
  { key: 'offline', label: 'Офлайн' }
];

/** Filter chips (as kept in the URL) → the event themes the API filters by. */
export function themesForFilters(filterKeys: string[]): string[] {
  return THEME_FILTERS.filter((f) => filterKeys.includes(f.key)).flatMap((f) => f.themes);
}

export const AGES = ['До 14', '14', '15', '16', '17', '18', '18+', '21+', 'Любой'];

export const CATN: Record<string, string> = {
  volunteering: 'волонтёрство',
  social: 'соцпроекты',
  eduevent: 'образование',
  contest: 'конкурсы',
  hackathon: 'хакатоны',
  olympiad: 'олимпиады',
  summer: 'летние программы',
  internship: 'стажировки',
  other: 'другое'
};

export const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

export const MONTHS_NOMINATIVE = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

export const TITLES: Record<string, string> = {
  home: 'Главное',
  news: 'Новости',
  opps: 'Возможности',
  fav: 'Избранное',
  vote: 'Голосование',
  settings: 'Настройки',
  profile: 'Профиль',
  publish: 'Публикация поста',
  auth: 'Вход'
};

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} ${one}`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function fmtDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${MONTHS[start.getMonth()]}`;
  }
  return `${fmtDate(startIso)} – ${fmtDate(endIso)}`;
}

/** Date (or date range) and time as one string for cards/detail views — joined by a comma, not a separate field. */
export function fmtEventWhen(eventDate: string | null, eventDateEnd?: string | null, eventTime?: string | null): string {
  if (!eventDate) return '';
  const datePart = eventDateEnd ? fmtDateRange(eventDate, eventDateEnd) : fmtDate(eventDate);
  return eventTime ? `${datePart}, ${eventTime}` : datePart;
}
