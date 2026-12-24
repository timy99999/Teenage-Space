import { plural } from '../../data/constants';
import type { Planner } from '../../hooks/usePlanner';
import { clock, PHASE_MINUTES, ROUNDS, type Phase, type Pomodoro } from '../../hooks/usePomodoro';
import { overdue, tasksOn, undated } from '../../lib/planner';
import { minutesLabel } from '../../lib/plannerStats';

const PHASE_LABEL: Record<Phase, string> = { focus: 'Работаем', short: 'Короткий перерыв', long: 'Длинный перерыв' };

interface FocusViewProps {
  planner: Planner;
  today: string;
  pomodoro: Pomodoro;
}

export function FocusView({ planner, today, pomodoro }: FocusViewProps) {
  const { phase, round, running, started, remaining, share } = pomodoro;
  const open = [
    ...overdue(planner.tasks, today),
    ...tasksOn(planner.tasks, planner.marks, today).flatMap((t) => (t.done ? [] : [t.task])),
    ...undated(planner.tasks)
  ];
  const chosen = planner.tasks.find((t) => t.id === pomodoro.taskId);
  const options = [...new Map([...open, ...(chosen ? [chosen] : [])].map((t) => [t.id, t])).values()];
  const todays = planner.focus.filter((f) => f.day === today);

  return (
    <div className="ts-focus">
      <h1>{PHASE_LABEL[phase]}</h1>
      <div className="ts-focus-clock" role="timer" aria-label={`Осталось ${clock(remaining)}`}>
        {clock(remaining)}
      </div>
      <div className="ts-focus-track" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </div>
      <div className="ts-focus-rounds">
        Помодоро {Math.min(round + (phase === 'focus' ? 1 : 0), ROUNDS)} из {ROUNDS}
      </div>
      <div className="ts-focus-actions">
        <button className="ts-calendar-add" onClick={running ? pomodoro.pause : pomodoro.start}>
          {running ? 'Пауза' : started ? 'Продолжить' : phase === 'focus' ? 'Начать' : 'Начать перерыв'}
        </button>
        {started && (
          <button className="ts-btn-ghost" onClick={pomodoro.reset}>
            Сбросить
          </button>
        )}
        {phase !== 'focus' && (
          <button className="ts-btn-ghost" onClick={pomodoro.skipBreak}>
            Пропустить перерыв
          </button>
        )}
      </div>
      <label className="ts-focus-task">
        <span className="ts-field-label">Над чем работаете</span>
        <select className="ts-input" value={chosen?.id ?? ''} onChange={(e) => pomodoro.setTask(e.target.value || null)}>
          <option value="">Без задачи</option>
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      <p className="ts-task-hint">
        Сегодня:{' '}
        {todays.length
          ? `${plural(todays.length, 'помодоро', 'помодоро', 'помодоро')}, ${minutesLabel(todays.reduce((s, f) => s + f.minutes, 0))}`
          : 'пока ничего'}
        .
      </p>
      <p className="ts-task-hint">
        {PHASE_MINUTES.focus} минут работы, {PHASE_MINUTES.short} минут перерыва, после четырёх раз — {PHASE_MINUTES.long}. Таймер идёт,
        даже если закрыть страницу, но звук в конце будет, только пока открыт планировщик.
      </p>
    </div>
  );
}
