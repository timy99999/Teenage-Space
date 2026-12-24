import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useUI } from '../../contexts/UIContext';
import type { useHabits } from '../../hooks/useHabits';
import type { Planner } from '../../hooks/usePlanner';
import { entriesOn, type CalendarEntry } from '../../lib/calendar';
import { addDays, cellState, dayLabel, inRowOrder, mondayOf, weekdayOf } from '../../lib/habits';
import { doneToday, emptyDraft, overdue, overload, relativeDay, tasksOn, type DayTask, type Task } from '../../lib/planner';
import type { EventItem, PersonalEvent } from '../../types';
import { ConfirmDialog } from '../ConfirmDialog';
import { DayEvents } from './DayEvents';
import { GoalList } from './GoalList';
import { Lessons } from './Lessons';
import { TaskRow } from './TaskRow';

const DEADLINE_DAYS = 7;

interface TodayViewProps {
  planner: Planner;
  today: string;
  entries: CalendarEntry[];
  habits: ReturnType<typeof useHabits>;
  onOpen: (task: Task, day: string) => void;
  onNew: (title: string) => void;
  onMove: (tasks: Task[]) => void;
  onOwn: (event: PersonalEvent) => void;
  onPrepare: (event: EventItem) => void;
}

function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="ts-planner-block">
      <div className="ts-planner-block-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TodayView({ planner, today, entries, habits, onOpen, onNew, onMove, onOwn, onPrepare }: TodayViewProps) {
  const { flash } = useUI();
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Task | null>(null);

  const planned = tasksOn(planner.tasks, planner.marks, today);
  const all = [...planned, ...doneToday(planner.tasks, today)];
  const open = planned.filter((t) => !t.done);
  const done = all.filter((t) => t.done);
  const timeOf = (t: DayTask) => (t.deadlineOnly ? t.task.deadlineTime : t.task.startTime);
  const late = overdue(planner.tasks, today);

  const lastDay = addDays(today, DEADLINE_DAYS);
  // Those due today without a day of their own are in the main list already.
  const deadlines = [
    ...planner.tasks
      .filter((t) => !t.doneAt && t.deadlineDay && t.deadlineDay >= today && t.deadlineDay <= lastDay && (t.day || t.deadlineDay > today))
      .map((task) => ({ day: task.deadlineDay!, id: task.id, title: task.title, open: () => onOpen(task, today), event: null as EventItem | null })),
    ...entries.flatMap((e) =>
      e.kind === 'deadline' && e.start > today && e.start <= lastDay ? [{ day: e.start, id: e.event.id, title: e.event.title, open: null, event: e.event }] : []
    )
  ].sort((a, b) => a.day.localeCompare(b.day));

  const crowded = Array.from({ length: DEADLINE_DAYS }, (_, i) => addDays(today, i)).flatMap((day) => {
    const events = entries.filter((e) => e.kind === 'deadline' && e.start === day).length;
    return overload(planner.tasks, planner.marks, day, today, events) ?? [];
  });
  const lessons = planner.data?.settings.lessonsOn ? planner.lessons.filter((l) => l.weekday === weekdayOf(today)) : [];

  const { data: habitData, at } = habits;
  const dueHabits = at
    ? inRowOrder(habitData?.habits ?? []).flatMap((h) => {
        const state = cellState(h, today, at);
        return state === 'done' || state === 'blank' ? [{ habit: h, done: state === 'done' }] : [];
      })
    : [];

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || adding) return;
    setAdding(true);
    try {
      await planner.save({ ...emptyDraft(today), title: title.trim() });
      setTitle('');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось добавить');
    } finally {
      setAdding(false);
    }
  };

  const list = (items: DayTask[]) => (
    <ul className="ts-tasks">
      {items.map((item) => (
        <TaskRow key={item.task.id} item={item} today={today} planner={planner} onOpen={() => onOpen(item.task, item.day)} />
      ))}
    </ul>
  );
  const timed = open.filter(timeOf);
  const untimed = open.filter((t) => !timeOf(t));

  return (
    <div className="ts-planner-today">
      <div>
        <div className="ts-planner-day">
          <h1>Сегодня, {dayLabel(today)}</h1>
          {all.length > 0 && (
            <div className="ts-planner-progress">
              <span>
                Сделано {done.length} из {all.length}
              </span>
              <span className="track" aria-hidden="true">
                <span style={{ width: `${(done.length / all.length) * 100}%` }} />
              </span>
            </div>
          )}
        </div>

        <form className="ts-planner-quick" onSubmit={add}>
          <input
            className="ts-input"
            placeholder="Добавить задачу на сегодня"
            aria-label="Новая задача на сегодня"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="ts-calendar-add" disabled={adding || !title.trim()}>
            Добавить
          </button>
          <button
            type="button"
            className="ts-btn-ghost"
            onClick={() => {
              onNew(title.trim());
              setTitle('');
            }}
          >
            Подробнее
          </button>
        </form>

        {crowded.length > 0 && (
          <p className="ts-planner-warning">
            Много всего: {crowded.join(', ')}. Может, что-то перенести? <Link to="/cabinet/planner?view=week">Открыть неделю</Link>
          </p>
        )}

        {late.length > 0 && (
          <Block
            title={`Просрочено · ${late.length}`}
            action={
              late.length > 1 && (
                <button className="ts-btn-ghost" onClick={() => onMove(late)}>
                  Перенести всё
                </button>
              )
            }
          >
            <ul className="ts-tasks">
              {late.map((task) => (
                <TaskRow
                  key={task.id}
                  item={{ task, day: today, done: false, deadlineOnly: false }}
                  today={today}
                  planner={planner}
                  showDay
                  onOpen={() => onOpen(task, today)}
                >
                  <button onClick={() => planner.move([task.id], today)}>На сегодня</button>
                  <button onClick={() => onMove([task])}>Другой день</button>
                  <button onClick={() => setRemoving(task)}>Удалить</button>
                </TaskRow>
              ))}
            </ul>
          </Block>
        )}

        {timed.length > 0 && <Block title="По времени">{list(timed)}</Block>}
        {untimed.length > 0 && <Block title={timed.length ? 'В течение дня' : 'Задачи'}>{list(untimed)}</Block>}
        {all.length === 0 && late.length === 0 && (
          <p className="ts-planner-empty">На сегодня задач нет. Добавьте первую строкой выше.</p>
        )}
        {open.length === 0 && done.length > 0 && <p className="ts-planner-empty">Всё на сегодня сделано!</p>}
        {done.length > 0 && <Block title="Сделано">{list(done)}</Block>}
      </div>

      <aside>
        {lessons.length > 0 && (
          <Block title="Уроки">
            <Lessons lessons={lessons} />
          </Block>
        )}
        <Block title="Мероприятия">
          {entriesOn(entries, today).length ? (
            <DayEvents entries={entriesOn(entries, today)} onOwn={onOwn} />
          ) : (
            <p className="ts-planner-empty">
              Сегодня ничего нет. Добавленное в <Link to="/cabinet/calendar">календарь</Link> появится здесь.
            </p>
          )}
        </Block>
        {deadlines.length > 0 && (
          <Block title="Ближайшие дедлайны">
            <ul className="ts-planner-deadlines">
              {deadlines.map((d) => (
                <li key={d.id}>
                  <span className="when">{relativeDay(d.day, today)}</span>
                  {d.open ? (
                    <button type="button" onClick={d.open}>
                      {d.title}
                    </button>
                  ) : (
                    <Link to={`/cabinet/planner?event=${d.id}`}>{d.title}</Link>
                  )}
                  {d.event && !planner.tasks.some((t) => t.eventId === d.id) && (
                    <button type="button" className="prepare" onClick={() => onPrepare(d.event!)}>
                      Подготовиться
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Block>
        )}
        <Block title="Цели недели">
          <GoalList planner={planner} period="week" start={mondayOf(today)} canAdd />
        </Block>
        {dueHabits.length > 0 && (
          <Block title="Привычки">
            <ul className="ts-planner-habits">
              {dueHabits.map(({ habit, done: kept }) => (
                <li key={habit.id}>
                  <label>
                    <input type="checkbox" checked={kept} onChange={() => habits.toggle(habit.id, today, !kept)} />
                    <span>{habit.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Block>
        )}
      </aside>

      {removing && (
        <ConfirmDialog
          title="Удалить задачу?"
          message={`«${removing.title}» исчезнет из планировщика и календаря.`}
          confirmLabel="Удалить"
          danger
          onConfirm={() => {
            const { id } = removing;
            setRemoving(null);
            planner.remove(id).catch((err) => flash(err instanceof Error ? err.message : 'Не удалось удалить'));
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
