import { useState, type FormEvent } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import type { Period } from '../../lib/plannerStats';

interface GoalListProps {
  planner: Planner;
  period: Period;
  /** Monday or the 1st. */
  start: string;
  /** Goals of a period that is over can only be looked at and marked. */
  canAdd: boolean;
}

export function GoalList({ planner, period, start, canAdd }: GoalListProps) {
  const { flash } = useUI();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const goals = planner.goals.filter((g) => g.period === period && g.startDay === start);
  const done = goals.filter((g) => g.done).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      await planner.addGoal(title.trim(), period, start);
      setTitle('');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось добавить цель');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {goals.length > 0 && (
        <>
          <div className="ts-planner-progress">
            <span>
              {done} из {goals.length} · {Math.round((done / goals.length) * 100)}%
            </span>
            <span className="track" aria-hidden="true">
              <span style={{ width: `${(done / goals.length) * 100}%` }} />
            </span>
          </div>
          <ul className="ts-planner-habits">
            {goals.map((goal) => (
              <li key={goal.id} className="ts-task-line">
                <label className={`ts-subtask${goal.done ? ' done' : ''}`}>
                  <input type="checkbox" checked={goal.done} onChange={() => planner.setGoalDone(goal.id, !goal.done)} />
                  <span>{goal.title}</span>
                </label>
                <button
                  type="button"
                  className="ts-link-remove"
                  aria-label={`Удалить цель: ${goal.title}`}
                  onClick={() => planner.removeGoal(goal.id).catch(() => flash('Не удалось удалить'))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {canAdd ? (
        <form className="ts-task-line" onSubmit={add}>
          <input
            className="ts-input"
            placeholder={period === 'week' ? 'Цель на неделю' : 'Цель на месяц'}
            aria-label={period === 'week' ? 'Новая цель на неделю' : 'Новая цель на месяц'}
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="ts-btn-ghost" disabled={busy || !title.trim()}>
            Добавить
          </button>
        </form>
      ) : (
        goals.length === 0 && <p className="ts-planner-empty">Целей не было.</p>
      )}
    </>
  );
}
