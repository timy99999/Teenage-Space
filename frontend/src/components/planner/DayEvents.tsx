import { useSearchParams } from 'react-router-dom';
import { categoryColor, customColor } from '../../data/constants';
import type { CalendarEntry } from '../../lib/calendar';
import type { PersonalEvent } from '../../types';

interface DayEventsProps {
  /** Entries of one day: events of the calendar and the user's own. */
  entries: CalendarEntry[];
  onOwn: (event: PersonalEvent) => void;
}

/** What the calendar holds for a day, one line each. */
export function DayEvents({ entries, onOwn }: DayEventsProps) {
  const [params, setParams] = useSearchParams();
  const open = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('event', id);
    setParams(next);
  };

  return (
    <ul className="ts-day-events">
      {entries.map((e) =>
        e.kind === 'own' ? (
          <li key={e.event.id} style={customColor(e.event.color)}>
            <button type="button" onClick={() => onOwn(e.event)}>
              <span className="title">{e.event.title}</span>
              <span className="meta">{e.event.time ?? 'моё мероприятие'}</span>
            </button>
          </li>
        ) : e.kind === 'date' || e.kind === 'deadline' ? (
          <li key={`${e.event.id}-${e.kind}`} style={categoryColor(e.event.categories[0] ?? e.event.category)}>
            <button type="button" onClick={() => open(e.event.id)}>
              <span className="title">{e.event.title}</span>
              <span className="meta">{e.kind === 'deadline' ? 'дедлайн регистрации' : 'мероприятие'}</span>
            </button>
          </li>
        ) : null
      )}
    </ul>
  );
}
