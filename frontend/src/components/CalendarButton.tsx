import type { EventItem } from '../types';
import { useCalendar } from '../contexts/CalendarContext';

function CalendarIcon({ added }: { added: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      {added ? <path d="m8.5 15.5 2.5 2.5 4.5-4.5" /> : <path d="M12 13v5M9.5 15.5h5" />}
    </svg>
  );
}

/** Adds the event to the personal calendar or takes it out. An icon on cards, with the
 *  words next to it in the full views. */
export function CalendarButton({ event, labelled = false }: { event: EventItem; labelled?: boolean }) {
  const { has, toggle, loading } = useCalendar();
  const added = has(event.id);
  const action = added ? 'Убрать из календаря' : 'Добавить в календарь';
  return (
    <button
      type="button"
      className={`${labelled ? 'ts-cal-btn' : 'ts-fav-btn'} calendar${added ? ' on' : ''}`}
      title={action}
      aria-label={action}
      disabled={loading}
      onClick={(e) => {
        e.stopPropagation();
        toggle(event);
      }}
    >
      <CalendarIcon added={added} />
      {labelled && <span>{added ? 'В календаре' : 'Добавить в календарь'}</span>}
    </button>
  );
}
