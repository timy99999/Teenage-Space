import { useEffect, useState } from 'react';
import type { Planner } from '../../hooks/usePlanner';
import { dayParts, entriesOn, type CalendarEntry } from '../../lib/calendar';
import { addDays, dayLabel, mondayOf, rangeLabel, WEEKDAYS, WEEKDAYS_SHORT } from '../../lib/habits';
import { repeats, tasksOn, type Task } from '../../lib/planner';
import type { PersonalEvent } from '../../types';
import { DayEvents } from './DayEvents';
import { Lessons } from './Lessons';
import { TaskRow } from './TaskRow';

interface WeekViewProps {
  planner: Planner;
  today: string;
  entries: CalendarEntry[];
  onOpen: (task: Task, day: string) => void;
  onNew: (day: string) => void;
  onMove: (tasks: Task[]) => void;
  onOwn: (event: PersonalEvent) => void;
  onLessons: () => void;
}

/** Seven columns, or a list of days on a narrow screen. Tasks are dragged between days with
 *  a mouse; «Перенести» does the same everywhere. */
export function WeekView({ planner, today, entries, onOpen, onNew, onMove, onOwn, onLessons }: WeekViewProps) {
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [over, setOver] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const { ensure } = planner;
  const showLessons = planner.data?.settings.lessonsOn;
  useEffect(() => ensure(monday), [ensure, monday]);

  const drop = (id: string, day: string) => {
    setOver(null);
    const task = planner.tasks.find((t) => t.id === id);
    if (task && !repeats(task) && task.day !== day) planner.move([id], day);
  };

  return (
    <div>
      <div className="ts-calendar-head">
        <h1 className="ts-calendar-title" aria-live="polite">
          {rangeLabel(days[0], days[6])}
        </h1>
        {!days.includes(today) && (
          <button className="ts-calendar-today" onClick={() => setMonday(mondayOf(today))}>
            Сегодня
          </button>
        )}
        <button className="ts-calendar-arrow" aria-label="Предыдущая неделя" onClick={() => setMonday(addDays(monday, -7))}>
          ‹
        </button>
        <button className="ts-calendar-arrow" aria-label="Следующая неделя" onClick={() => setMonday(addDays(monday, 7))}>
          ›
        </button>
      </div>
      <button className="ts-btn-ghost ts-week-lessons" onClick={onLessons}>
        Расписание уроков
      </button>
      <div className="ts-week">
        {days.map((day, i) => {
          const tasks = tasksOn(planner.tasks, planner.marks, day);
          const events = entriesOn(entries, day);
          const lessons = showLessons ? planner.lessons.filter((l) => l.weekday === i + 1) : [];
          return (
            <section
              key={day}
              className={`ts-week-day${day === today ? ' today' : ''}${over === day ? ' over' : ''}`}
              aria-label={`${WEEKDAYS[i]}, ${dayLabel(day)}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (over !== day) setOver(day);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(e.dataTransfer.getData('text/plain'), day);
              }}
            >
              <header>
                <span className="weekday">{WEEKDAYS_SHORT[i]}</span>
                <span className="num">{dayParts(day).date}</span>
                <button type="button" aria-label={`Добавить задачу на ${dayLabel(day)}`} onClick={() => onNew(day)}>
                  +
                </button>
              </header>
              {lessons.length > 0 && <Lessons lessons={lessons} />}
              {events.length > 0 && <DayEvents entries={events} onOwn={onOwn} />}
              <ul className="ts-tasks">
                {tasks.map((item) => {
                  const movable = !repeats(item.task) && !item.done;
                  return (
                    <TaskRow
                      key={item.task.id}
                      item={item}
                      today={today}
                      planner={planner}
                      draggable={movable}
                      onOpen={() => onOpen(item.task, day)}
                    >
                      {movable && <button onClick={() => onMove([item.task])}>Перенести</button>}
                    </TaskRow>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
