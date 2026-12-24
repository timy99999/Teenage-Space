import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EventCalendar } from '../components/EventCalendar';
import { Loader } from '../components/Loader';
import { PersonalEventForm } from '../components/PersonalEventForm';
import { FocusView } from '../components/planner/FocusView';
import { LessonsDialog } from '../components/planner/LessonsDialog';
import { MorningPlan } from '../components/planner/MorningPlan';
import { MoveDialog } from '../components/planner/MoveDialog';
import { PlannerChannels } from '../components/planner/PlannerChannels';
import { PrepDialog } from '../components/planner/PrepDialog';
import { ResultsView } from '../components/planner/ResultsView';
import { TaskForm } from '../components/planner/TaskForm';
import { TaskRow } from '../components/planner/TaskRow';
import { TodayView } from '../components/planner/TodayView';
import { WeekView } from '../components/planner/WeekView';
import { useAuth } from '../contexts/AuthContext';
import { useCalendar } from '../contexts/CalendarContext';
import { useFavorites } from '../hooks/useFavorites';
import { useHabits } from '../hooks/useHabits';
import { usePersonalEvents } from '../hooks/usePersonalEvents';
import { usePlanner } from '../hooks/usePlanner';
import { clock, usePomodoro } from '../hooks/usePomodoro';
import { calendarEntries } from '../lib/calendar';
import { plural } from '../data/constants';
import { undated, type Task } from '../lib/planner';
import type { EventItem, PersonalEvent } from '../types';

const VIEWS = [
  { key: 'today', label: 'Сегодня' },
  { key: 'week', label: 'Неделя' },
  { key: 'month', label: 'Месяц' },
  { key: 'someday', label: 'Без даты' },
  { key: 'results', label: 'Цели и итоги' },
  { key: 'focus', label: 'Помодоро' }
];

/** Tasks together with what the calendar and the habit tracker hold for the same days. */
export function CabinetPlannerPage() {
  const { session } = useAuth();
  const planner = usePlanner();
  const pomodoro = usePomodoro(session?.user.id ?? '', planner.addFocus);
  const calendar = useCalendar();
  const personal = usePersonalEvents();
  const habits = useHabits();
  const { favorites, toggle } = useFavorites();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((v) => v.key === params.get('view'))?.key ?? 'today';
  const [form, setForm] = useState<{ task: Task | null; day: string | null; title?: string } | null>(null);
  const [moving, setMoving] = useState<Task[]>([]);
  const [preparing, setPreparing] = useState<EventItem | null>(null);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [own, setOwn] = useState<PersonalEvent | null>(null);

  const entries = useMemo(() => calendarEntries(calendar.events, personal.own), [calendar.events, personal.own]);

  if (!planner.data) {
    return planner.error ? (
      <div className="ts-cabinet-note" role="alert">
        Не удалось загрузить планировщик.{' '}
        <button className="ts-btn-outline small" onClick={planner.reload}>
          Повторить
        </button>
      </div>
    ) : (
      <Loader />
    );
  }

  const { today } = planner.data;
  const someday = undated(planner.tasks);
  const openTask = (task: Task, day: string) => setForm({ task, day });

  return (
    <>
      <div className="ts-planner-views" role="group" aria-label="Вид планировщика">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            className={view === v.key ? 'on' : ''}
            aria-pressed={view === v.key}
            onClick={() => setParams(v.key === 'today' ? {} : { view: v.key }, { replace: true })}
          >
            {v.label}
            {v.key === 'someday' && someday.length > 0 && ` · ${someday.length}`}
            {v.key === 'focus' && pomodoro.started && ` · ${clock(pomodoro.remaining)}`}
          </button>
        ))}
      </div>
      {(calendar.error || personal.error) && (
        <div className="ts-cabinet-note" role="alert">
          Не удалось загрузить мероприятия.{' '}
          <button
            className="ts-btn-outline small"
            onClick={() => {
              calendar.reload();
              personal.reload();
            }}
          >
            Повторить
          </button>
        </div>
      )}

      {view === 'month' ? (
        <EventCalendar events={calendar.events} favorites={favorites} onToggleFav={toggle} personal={personal} planner={planner} />
      ) : (
        <div className="ts-planner">
          {view === 'today' && (
            <TodayView
              planner={planner}
              today={today}
              entries={entries}
              habits={habits}
              onOpen={openTask}
              onNew={(title) => setForm({ task: null, day: today, title })}
              onMove={setMoving}
              onOwn={setOwn}
              onPrepare={setPreparing}
            />
          )}
          {view === 'week' && (
            <WeekView
              planner={planner}
              today={today}
              entries={entries}
              onOpen={openTask}
              onNew={(day) => setForm({ task: null, day })}
              onMove={setMoving}
              onOwn={setOwn}
              onLessons={() => setLessonsOpen(true)}
            />
          )}
          {view === 'results' && <ResultsView planner={planner} today={today} />}
          {view === 'focus' && <FocusView planner={planner} today={today} pomodoro={pomodoro} />}
          {view === 'someday' && (
            <>
              <div className="ts-planner-block-head">
                <h1>Без даты</h1>
                <button className="ts-calendar-add" onClick={() => setForm({ task: null, day: null })}>
                  + Задача
                </button>
              </div>
              {someday.length ? (
                <ul className="ts-tasks">
                  {someday.map((task) => (
                    <TaskRow
                      key={task.id}
                      item={{ task, day: today, done: false, deadlineOnly: false }}
                      today={today}
                      planner={planner}
                      onOpen={() => openTask(task, today)}
                    >
                      <button onClick={() => planner.move([task.id], today)}>На сегодня</button>
                      <button onClick={() => setMoving([task])}>Выбрать день</button>
                    </TaskRow>
                  ))}
                </ul>
              ) : (
                <p className="ts-planner-empty">Здесь будут задачи, для которых вы ещё не выбрали день.</p>
              )}
            </>
          )}

          {view === 'today' && (
            <section className="ts-planner-block ts-planner-remind">
              <div className="ts-planner-block-head">
                <h2>Куда напоминать о задачах</h2>
              </div>
              <p className="ts-task-hint">
                Время выбирается в самой задаче. Название задачи будет видно в сообщении и на заблокированном экране.
              </p>
              <PlannerChannels planner={planner} />
              <MorningPlan planner={planner} />
            </section>
          )}
        </div>
      )}

      {lessonsOpen && <LessonsDialog planner={planner} onClose={() => setLessonsOpen(false)} />}
      {preparing && <PrepDialog planner={planner} event={preparing} onClose={() => setPreparing(null)} />}
      {form && <TaskForm planner={planner} {...form} onClose={() => setForm(null)} />}
      {moving.length > 0 && (
        <MoveDialog
          title={moving.length === 1 ? moving[0].title : plural(moving.length, 'задача', 'задачи', 'задач')}
          today={today}
          onMove={(day) => {
            planner.move(moving.map((t) => t.id), day);
            setMoving([]);
          }}
          onClose={() => setMoving([])}
        />
      )}
      {own && (
        <div className="ts-modal-overlay">
          <div className="ts-task-form" role="dialog" aria-modal="true" aria-label="Моё мероприятие">
            <PersonalEventForm day={own.day} initial={own} onSave={personal.save} onClose={() => setOwn(null)} />
          </div>
        </div>
      )}
    </>
  );
}
