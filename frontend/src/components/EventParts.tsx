import type { EventItem } from '../types';
import { CATS, EVENT_MODES, fmtDate, fmtEventWhen, interestLabel } from '../data/constants';
import { trackLinkClick, type LinkKind } from '../lib/tracking';
import { SITE_URL } from './Seo';
import { CalendarButton } from './CalendarButton';
import { ShareButton } from './ShareButton';

// Pieces shared by every full view of an event: the modal / permalink page (EventDetails)
// and the calendar's full-width block (EventRow).

function telegramUrl(handle: string): string {
  if (handle.startsWith('http')) return handle;
  return `https://t.me/${handle.replace(/^@/, '')}`;
}

function instagramUrl(handle: string): string {
  if (handle.startsWith('http')) return handle;
  return `https://instagram.com/${handle.replace(/^@/, '')}`;
}

export function eventCategoryLabel(event: EventItem): string {
  return (event.categories.length ? event.categories : [event.category])
    .map((k) => CATS.find((c) => c.key === k)?.label ?? k)
    .join(' · ');
}

function eventFields(event: EventItem): { l: string; v: string }[] {
  const themeLabel = event.themes.map(interestLabel).join(', ');
  // `?? []`: a copy cached by an older version of the site has no modes.
  const modes = EVENT_MODES.filter((m) => (event.modes ?? []).includes(m.key));
  const modeLabel = modes.length > 1 ? 'Онлайн и офлайн' : modes[0]?.label;
  const priceLabel = event.price === 'free' ? 'Бесплатно' : event.cost ?? '';
  return [
    ...(themeLabel ? [{ l: 'Тема', v: themeLabel }] : []),
    { l: 'Возраст', v: event.ageLabel },
    ...(modeLabel ? [{ l: 'Формат', v: modeLabel }] : []),
    ...(event.format ? [{ l: 'Участие', v: event.format }] : []),
    ...(priceLabel ? [{ l: 'Цена', v: priceLabel }] : []),
    { l: 'Уровень', v: event.level === 'local' ? 'Локальное' : 'Международное' },
    ...(event.eventDate ? [{ l: 'Дата', v: fmtEventWhen(event.eventDate, event.eventDateEnd, event.eventTime) }] : []),
    ...(event.deadlineDate ? [{ l: 'Дедлайн регистрации', v: fmtDate(event.deadlineDate) }] : []),
    ...(event.place ? [{ l: 'Адрес', v: event.place }] : [])
  ];
}

export function EventFields({ event }: { event: EventItem }) {
  return (
    <div className="ts-modal-fields">
      {eventFields(event).map((f) => (
        <div className="ts-modal-field" key={f.l}>
          <div className="ts-modal-field-label">{f.l}</div>
          <div className="ts-modal-field-value">{f.v}</div>
        </div>
      ))}
    </div>
  );
}

export function hasEventLinks(event: EventItem): boolean {
  return !!event.instagram || !!event.telegram || event.extraLinks.length > 0;
}

export function EventLinks({ event, loggedIn }: { event: EventItem; loggedIn: boolean }) {
  const track = (kind: LinkKind) => trackLinkClick(kind, loggedIn, { targetType: 'event', targetId: event.id });
  return (
    <>
      {event.instagram && (
        <a
          href={instagramUrl(event.instagram)}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link ghost insta"
          onClick={() => track('instagram')}
        >
          Instagram
        </a>
      )}
      {event.telegram && (
        <a
          href={telegramUrl(event.telegram)}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link ghost"
          onClick={() => track('telegram')}
        >
          Telegram
        </a>
      )}
      {event.extraLinks.map((link, i) => (
        <a
          key={i}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link ghost"
          onClick={() => track('extra_link')}
        >
          {link.title || 'Ссылка'}
        </a>
      ))}
    </>
  );
}

interface EventActionsProps {
  event: EventItem;
  fav: boolean;
  onToggleFav: () => void;
  loggedIn: boolean;
}

/** Favourite, share, personal calendar, register. */
export function EventActions({ event, fav, onToggleFav, loggedIn }: EventActionsProps) {
  return (
    <>
      <button
        className={`ts-fav-btn big${fav ? ' on' : ''}`}
        onClick={onToggleFav}
        title="В избранное"
        aria-label="В избранное"
        aria-pressed={fav}
      >
        ★
      </button>
      <ShareButton url={`${SITE_URL}/opportunities/event/${event.id}`} title={event.title} />
      <CalendarButton event={event} labelled />
      {event.registrationUrl && (
        <a
          href={event.registrationUrl}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link"
          onClick={() => trackLinkClick('registration', loggedIn, { targetType: 'event', targetId: event.id })}
        >
          Регистрация
        </a>
      )}
    </>
  );
}
