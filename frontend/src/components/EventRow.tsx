import { useEffect, type ReactNode } from 'react';
import type { EventItem } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { trackCardView } from '../lib/tracking';
import { categoryColor } from '../data/constants';
import { EventActions, EventFields, EventLinks, eventCategoryLabel } from './EventParts';
import { ReportButton } from './ReportButton';

interface EventRowProps {
  event: EventItem;
  /** Why it is listed on this day, e.g. «Дедлайн регистрации». */
  note?: string;
  /** Category whose colour marks the block. */
  colorKey: string;
  fav: boolean;
  onToggleFav: () => void;
  /** More buttons after the usual ones. */
  children?: ReactNode;
}

/** An event spread across the page width, without the card and its photo — used under
 *  the calendar. */
export function EventRow({ event, note, colorKey, fav, onToggleFav, children }: EventRowProps) {
  const { session } = useAuth();
  const loggedIn = !!session;

  useEffect(() => {
    trackCardView('event', event.id, loggedIn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  return (
    <article className="ts-event-row" id={`calendar-event-${event.id}`} style={categoryColor(colorKey)}>
      <div className="ts-event-row-kicker">
        <span>{eventCategoryLabel(event)}</span>
        {note && <span className="note">{note}</span>}
      </div>
      <h3 className="ts-event-row-title">{event.title}</h3>
      <div className="ts-event-row-cols">
        <div>
          <p className="ts-modal-desc">{event.description}</p>
          {event.audience && (
            <div className="ts-modal-audience">
              <div className="ts-modal-field-label">Для кого</div>
              <p className="ts-modal-desc">{event.audience}</p>
            </div>
          )}
        </div>
        <EventFields event={event} />
      </div>
      <div className="ts-modal-actions">
        <EventActions event={event} fav={fav} onToggleFav={onToggleFav} loggedIn={loggedIn} />
        <EventLinks event={event} loggedIn={loggedIn} />
        {children}
      </div>
      <ReportButton event={event} />
    </article>
  );
}
