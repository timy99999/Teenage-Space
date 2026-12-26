import type { EventItem } from '../types';
import { EventPhoto } from './EventPhoto';
import { EventActions, EventFields, EventLinks, eventCategoryLabel, hasEventLinks } from './EventParts';
import { PublishInfo } from './PublishInfo';
import { ReportButton } from './ReportButton';

interface EventDetailsProps {
  event: EventItem;
  fav: boolean;
  onToggleFav: () => void;
  loggedIn: boolean;
}

/** The event's image + fields + action links — shared between the in-app modal
 *  (EventModal) and the standalone permalink page (EventPage), so the two never
 *  drift out of sync. */
export function EventDetails({ event, fav, onToggleFav, loggedIn }: EventDetailsProps) {
  return (
    <div className="ts-modal-grid">
      <div className="ts-modal-media">
        <div className="ts-modal-img">
          <EventPhoto src={event.imageUrl} alt={event.title} sizes="(max-width: 720px) 100vw, 540px" />
          {event.organizerName &&
            (event.organizerUrl ? (
              <a
                className="ts-card-organizer"
                href={event.organizerUrl}
                target="_blank"
                rel="noreferrer"
                title={event.organizerName}
              >
                {event.organizerName}
              </a>
            ) : (
              <span className="ts-card-organizer" title={event.organizerName}>
                {event.organizerName}
              </span>
            ))}
        </div>
        {hasEventLinks(event) && (
          <div className="ts-modal-media-links">
            <EventLinks event={event} loggedIn={loggedIn} />
          </div>
        )}
      </div>
      <div className="ts-modal-body">
        <div className="ts-modal-cat">{eventCategoryLabel(event)}</div>
        <h1 className="ts-modal-title">{event.title}</h1>
        <p className="ts-modal-desc">{event.description}</p>
        {event.audience && (
          <div className="ts-modal-audience">
            <div className="ts-modal-field-label">Для кого</div>
            <p className="ts-modal-desc">{event.audience}</p>
          </div>
        )}
        <EventFields event={event} />
        <div className="ts-modal-actions">
          <EventActions event={event} fav={fav} onToggleFav={onToggleFav} loggedIn={loggedIn} />
        </div>
        <ReportButton event={event} />
        <PublishInfo kind="event" id={event.id} />
      </div>
    </div>
  );
}
