import type { EventItem } from '../types';
import { CATS, EVENT_MODES, fmtDate, fmtEventWhen, interestLabel } from '../data/constants';
import { trackLinkClick, type LinkKind } from '../lib/tracking';
import { instagramUrl, mainLink, telegramUrl } from '../lib/eventLinks';
import { SITE_URL } from './Seo';
import { CalendarButton } from './CalendarButton';
import { ShareButton } from './ShareButton';

// Pieces shared by every full view of an event: the modal / permalink page (EventDetails)
// and the calendar's full-width block (EventRow).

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
    { l: 'Возраст', v: event.ageUnknown ? 'Не указан' : event.ageLabel },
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

/** The links listed apart from the main button (which may have taken one of them). */
function otherLinks(event: EventItem) {
  const taken = mainLink(event)?.source;
  return {
    instagram: taken === 'instagram' ? null : event.instagram,
    telegram: taken === 'telegram' ? null : event.telegram,
    extra: taken === 'extra' ? event.extraLinks.slice(1) : event.extraLinks
  };
}

export function hasEventLinks(event: EventItem): boolean {
  const { instagram, telegram, extra } = otherLinks(event);
  return !!instagram || !!telegram || extra.length > 0;
}

export function EventLinks({ event, loggedIn }: { event: EventItem; loggedIn: boolean }) {
  const track = (kind: LinkKind) => trackLinkClick(kind, loggedIn, { targetType: 'event', targetId: event.id });
  const { instagram, telegram, extra } = otherLinks(event);
  return (
    <>
      {instagram && (
        <a
          href={instagramUrl(instagram)}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link ghost insta"
          onClick={() => track('instagram')}
        >
          Instagram
        </a>
      )}
      {telegram && (
        <a
          href={telegramUrl(telegram)}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link ghost"
          onClick={() => track('telegram')}
        >
          Telegram
        </a>
      )}
      {extra.map((link, i) => (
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

/** Favourite, share, personal calendar, register (or the link filled in instead). */
export function EventActions({ event, fav, onToggleFav, loggedIn }: EventActionsProps) {
  const link = mainLink(event);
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
      {link && (
        <a
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="ts-pill-link"
          onClick={() => trackLinkClick(link.kind, loggedIn, { targetType: 'event', targetId: event.id })}
        >
          {link.label}
        </a>
      )}
    </>
  );
}
