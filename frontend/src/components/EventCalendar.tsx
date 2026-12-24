import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { EventItem, PersonalEvent } from '../types';
import type { Planner } from '../hooks/usePlanner';
import { PRIORITY_COLOR, repeats, tasksOn, type Task } from '../lib/planner';
import { CATS, MONTHS, MONTHS_NOMINATIVE, categoryColor, customColor, plural } from '../data/constants';
import {
  calendarEntries,
  dayParts,
  entriesOn,
  isUndated,
  layoutWeek,
  monthWeeks,
  shiftMonth,
  type CalendarEntry,
  type EntryKind,
  type WeekBar,
  type YearMonth
} from '../lib/calendar';
import { todayInBishkek } from '../lib/deadline';
import { EventRow } from './EventRow';
import { PersonalEventForm } from './PersonalEventForm';
import { PersonalEventRow } from './PersonalEventRow';
import { PrepDialog } from './planner/PrepDialog';
import { TaskForm } from './planner/TaskForm';
import { TaskRow } from './planner/TaskRow';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
/** Lines of titles per cell; the rest is summed up as «+N». */
const MAX_LANES = 3;

type Selection = { day: string } | { undatedId: string };

interface EventCalendarProps {
  events: EventItem[];
  /** Category tab the catalogue is on: its colour wins for events with several. */
  category?: string;
  favorites: Set<string>;
  onToggleFav: (id: string) => void;
  /** Personal calendar only: the user's own entries and the means to edit them. */
  personal?: {
    own: PersonalEvent[];
    save: (event: Omit<PersonalEvent, 'id'> & { id?: string }) => Promise<void>;
    remove: (id: string) => Promise<void>;
  };
  /** Personal calendar only: tasks of the planner, shown and edited here as well. */
  planner?: Planner;
}

function ClockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** Nothing left to prepare for: both the deadline and the event are in the past. */
function isOver(event: EventItem, today: string): boolean {
  const last = event.eventDateEnd || event.eventDate || event.deadlineDate;
  return !!last && last.slice(0, 10) < today;
}

function dayLabel(day: string): string {
  const { month, date } = dayParts(day);
  return `${date} ${MONTHS[month - 1]}`;
}

function kindsNote(kinds: EntryKind[]): string {
  if (kinds.length > 1) return 'Дата события и дедлайн регистрации';
  return kinds[0] === 'deadline' ? 'Дедлайн регистрации' : 'Дата события';
}

export function EventCalendar({ events, category, favorites, onToggleFav, personal, planner }: EventCalendarProps) {
  const today = todayInBishkek();
  const thisMonth: YearMonth = dayParts(today);
  const [month, setMonth] = useState<YearMonth>(thisMonth);
  const [selection, setSelection] = useState<Selection | null>(personal ? { day: today } : null);
  // 'new' or the id of the own entry being edited.
  const [editing, setEditing] = useState<string | null>(null);
  // The task whose form is open; null = a new one for the chosen day.
  const [taskForm, setTaskForm] = useState<{ task: Task | null; day: string } | null>(null);
  const [preparing, setPreparing] = useState<EventItem | null>(null);
  // Where to scroll after the next render: the details as a whole or one event in them.
  // A ref, not state — the click that sets it always changes `scrollTick` too.
  const scrollTo = useRef<string | null>(null);
  const [scrollTick, setScrollTick] = useState(0);

  const entries = useMemo(() => calendarEntries(events, personal?.own, planner?.tasks), [events, personal?.own, planner?.tasks]);
  const undated = useMemo(() => events.filter(isUndated), [events]);
  const weeks = useMemo(() => monthWeeks(month), [month]);

  const colorKey = (e: EventItem) =>
    category && e.categories.includes(category) ? category : e.categories[0] ?? e.category;

  const entryStyle = (e: CalendarEntry) => {
    if (e.kind === 'own') return customColor(e.event.color);
    if (e.kind === 'task' || e.kind === 'taskDeadline') return { '--cat': PRIORITY_COLOR[e.event.priority] } as CSSProperties;
    return categoryColor(colorKey(e.event));
  };
  const entryTitle = (e: CalendarEntry) => {
    const time = e.kind === 'own' ? e.event.time : e.kind === 'task' ? e.event.startTime : e.kind === 'taskDeadline' ? e.event.deadlineTime : null;
    return time ? `${time} ${e.event.title}` : e.event.title.trim();
  };
  const entryNote = (e: CalendarEntry) => {
    if (e.kind === 'own') return entryTitle(e);
    if (e.kind === 'task') return `${entryTitle(e)} — задача${e.event.doneAt ? ', выполнена' : ''}`;
    if (e.kind === 'taskDeadline') return `${entryTitle(e)} — дедлайн задачи`;
    return `${entryTitle(e)} — ${kindsNote([e.kind]).toLowerCase()}`;
  };

  const visible = entries.filter((e) => e.start <= weeks[weeks.length - 1][6] && e.end >= weeks[0][0]);
  const visibleCats = CATS.filter((c) => visible.some((e) => (e.kind === 'date' || e.kind === 'deadline') && colorKey(e.event) === c.key));

  const ensure = planner?.ensure;
  useEffect(() => ensure?.(weeks[0][0]), [ensure, weeks]);

  useEffect(() => {
    if (!scrollTo.current) return;
    document.getElementById(scrollTo.current)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start'
    });
    scrollTo.current = null;
  }, [scrollTick]);

  const select = (next: Selection | null, target: string | null) => {
    scrollTo.current = target;
    setSelection(next);
    setEditing(null);
    setScrollTick((n) => n + 1);
  };

  const selectedDay = selection && 'day' in selection ? selection.day : null;
  const undatedId = selection && 'undatedId' in selection ? selection.undatedId : null;

  const toggleDay = (day: string) =>
    selectedDay === day ? select(null, null) : select({ day }, 'calendar-details');

  const openBar = (bar: WeekBar, week: string[]) => {
    // A long event is on many days: stay on the chosen one if the bar covers it.
    const { start, end, event } = bar.entry;
    const keep = selectedDay && start <= selectedDay && selectedDay <= end;
    select({ day: keep ? selectedDay : week[bar.from] }, `calendar-event-${event.id}`);
  };

  const goTo = (next: YearMonth) => {
    setMonth(next);
    select(null, null);
  };

  // One block per event, even if both its date and its deadline fall on this day.
  const details = new Map<string, { event: EventItem; kinds: EntryKind[] }>();
  const ownDetails: PersonalEvent[] = [];
  if (selectedDay) {
    for (const entry of entriesOn(entries, selectedDay)) {
      if (entry.kind === 'own') {
        ownDetails.push(entry.event);
        continue;
      }
      if (entry.kind === 'task' || entry.kind === 'taskDeadline') continue; // listed below, with the repeating ones
      const { event, kind } = entry;
      const known = details.get(event.id);
      if (known) known.kinds.push(kind);
      else details.set(event.id, { event, kinds: [kind] });
    }
  }
  const dayTasks = planner && selectedDay ? tasksOn(planner.tasks, planner.marks, selectedDay) : [];
  // Planned for another day, but due on this one.
  const dueTasks = planner && selectedDay ? planner.tasks.filter((t) => t.day && t.day !== selectedDay && t.deadlineDay === selectedDay) : [];
  const undatedEvent = undated.find((e) => e.id === undatedId);
  if (undatedEvent) details.set(undatedEvent.id, { event: undatedEvent, kinds: [] });

  // Entries of a finished month are deleted, so nothing can be added there.
  const canAdd = !!personal && !!selectedDay && selectedDay.slice(0, 7) >= today.slice(0, 7);

  const isThisMonth = month.year === thisMonth.year && month.month === thisMonth.month;

  return (
    <div className="ts-calendar">
      <div className="ts-calendar-head">
        <h2 className="ts-calendar-title" aria-live="polite">
          {MONTHS_NOMINATIVE[month.month - 1]} {month.year}
        </h2>
        {!isThisMonth && (
          <button className="ts-calendar-today" onClick={() => goTo(thisMonth)}>
            Сегодня
          </button>
        )}
        <button className="ts-calendar-arrow" aria-label="Предыдущий месяц" onClick={() => goTo(shiftMonth(month, -1))}>
          ‹
        </button>
        <button className="ts-calendar-arrow" aria-label="Следующий месяц" onClick={() => goTo(shiftMonth(month, 1))}>
          ›
        </button>
      </div>

      <div className="ts-calendar-legend">
        <span>
          <i className="swatch" /> дата события
        </span>
        <span>
          <i className="swatch outline" /> <ClockIcon /> дедлайн{planner ? '' : ' регистрации'}
        </span>
        {planner && (
          <span>
            <i className="swatch task" /> задача
          </span>
        )}
        {visibleCats.map((c) => (
          <span key={c.key} style={categoryColor(c.key)}>
            <i className="dot" /> {c.label}
          </span>
        ))}
      </div>

      <div className="ts-calendar-grid">
        <div className="ts-calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        {weeks.map((week) => {
          const bars = layoutWeek(week, entries);
          return (
            <div className="ts-calendar-week" key={week[0]}>
              {week.map((day, col) => {
                const count =
                  entriesOn(entries, day).length +
                  (planner ? tasksOn(planner.tasks, planner.marks, day).filter((t) => repeats(t.task)).length : 0);
                const hidden = bars.filter((b) => b.lane >= MAX_LANES && b.from <= col && col <= b.to).length;
                const cls = [
                  'ts-calendar-day',
                  dayParts(day).month !== month.month ? 'outside' : '',
                  day === today ? 'today' : '',
                  day === selectedDay ? 'selected' : ''
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button
                    key={day}
                    className={cls}
                    style={{ gridColumn: col + 1 }}
                    aria-pressed={day === selectedDay}
                    aria-current={day === today ? 'date' : undefined}
                    aria-label={`${dayLabel(day)}, ${count ? plural(count, 'запись', 'записи', 'записей') : 'нет событий'}`}
                    onClick={() => toggleDay(day)}
                  >
                    <span className="num">{dayParts(day).date}</span>
                    {hidden > 0 && <span className="more">+{hidden}</span>}
                  </button>
                );
              })}
              {bars
                .filter((b) => b.lane < MAX_LANES)
                .map((b) => (
                  <button
                    key={`${b.entry.event.id}-${b.entry.kind}`}
                    className={[
                      'ts-calendar-bar',
                      b.entry.kind,
                      (b.entry.kind === 'task' || b.entry.kind === 'taskDeadline') && b.entry.event.doneAt ? 'done' : '',
                      b.continuesBefore ? 'cont-before' : '',
                      b.continuesAfter ? 'cont-after' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ ...entryStyle(b.entry), gridColumn: `${b.from + 1} / ${b.to + 2}`, gridRow: b.lane + 2 }}
                    title={entryNote(b.entry)}
                    onClick={() => openBar(b, week)}
                  >
                    {(b.entry.kind === 'deadline' || b.entry.kind === 'taskDeadline') && <ClockIcon />}
                    <span>{entryTitle(b.entry)}</span>
                  </button>
                ))}
            </div>
          );
        })}
      </div>

      {undated.length > 0 && (
        <div className="ts-calendar-undated">
          <span className="label">Без даты:</span>
          {undated.map((e) => (
            <button
              key={e.id}
              className={e.id === undatedId ? 'active' : ''}
              style={categoryColor(colorKey(e))}
              aria-pressed={e.id === undatedId}
              onClick={() => (e.id === undatedId ? select(null, null) : select({ undatedId: e.id }, 'calendar-details'))}
            >
              <i className="dot" />
              <span>{e.title.trim()}</span>
            </button>
          ))}
        </div>
      )}

      {selection && (
        <section className="ts-calendar-details" id="calendar-details" aria-live="polite">
          <div className="ts-calendar-details-head">
            <h2 className="ts-calendar-details-title">{selectedDay ? dayLabel(selectedDay) : 'Без даты'}</h2>
            <div className="ts-calendar-adds">
              {planner?.data && selectedDay && (
                <button className="ts-calendar-add" aria-label="Добавить задачу" onClick={() => setTaskForm({ task: null, day: selectedDay })}>
                  + Задача
                </button>
              )}
              {canAdd && editing !== 'new' && (
                <button className="ts-calendar-add" aria-label="Добавить мероприятие" onClick={() => setEditing('new')}>
                  + {planner ? 'Мероприятие' : 'Добавить'}
                </button>
              )}
            </div>
          </div>
          {personal && canAdd && editing === 'new' && (
            <PersonalEventForm key={selectedDay} day={selectedDay!} onSave={personal.save} onClose={() => setEditing(null)} />
          )}
          {planner && dayTasks.length + dueTasks.length > 0 && (
            <ul className="ts-tasks">
              {[...dayTasks, ...dueTasks.map((task) => ({ task, day: selectedDay!, done: !!task.doneAt, deadlineOnly: true }))].map((item) => (
                <TaskRow
                  key={item.task.id}
                  id={`calendar-event-${item.task.id}`}
                  item={item}
                  today={today}
                  planner={planner}
                  onOpen={() => setTaskForm({ task: item.task, day: item.day })}
                />
              ))}
            </ul>
          )}
          {personal &&
            ownDetails.map((event) =>
              editing === event.id ? (
                <PersonalEventForm
                  key={event.id}
                  day={event.day}
                  initial={event}
                  onSave={personal.save}
                  onClose={() => setEditing(null)}
                />
              ) : (
                <PersonalEventRow
                  key={event.id}
                  event={event}
                  onEdit={() => setEditing(event.id)}
                  onRemove={() => personal.remove(event.id)}
                />
              )
            )}
          {[...details.values()].map(({ event, kinds }) => (
            <EventRow
              key={event.id}
              event={event}
              note={kinds.length ? kindsNote(kinds) : undefined}
              colorKey={colorKey(event)}
              fav={favorites.has(event.id)}
              onToggleFav={() => onToggleFav(event.id)}
            >
              {planner?.data && !isOver(event, today) && !planner.tasks.some((t) => t.eventId === event.id) && (
                <button className="ts-btn-ghost" onClick={() => setPreparing(event)}>
                  Разложить на шаги
                </button>
              )}
            </EventRow>
          ))}
          {details.size === 0 && ownDetails.length === 0 && dayTasks.length + dueTasks.length === 0 && editing !== 'new' && <p className="ts-calendar-none">В этот день ничего нет</p>}
        </section>
      )}
      {planner && preparing && <PrepDialog planner={planner} event={preparing} onClose={() => setPreparing(null)} />}
      {planner && taskForm && (
        <TaskForm planner={planner} task={taskForm.task} day={taskForm.day} onClose={() => setTaskForm(null)} />
      )}
    </div>
  );
}
