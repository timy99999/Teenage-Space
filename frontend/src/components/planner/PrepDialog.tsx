import { useState, type FormEvent } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import { trackFeature } from '../../lib/tracking';
import { todayInBishkek } from '../../lib/habits';
import { prepDraft, prepSteps } from '../../lib/prep';
import type { EventItem } from '../../types';
import { DateField } from '../DateField';

interface PrepDialogProps {
  planner: Planner;
  event: EventItem;
  onClose: () => void;
}

/** Suggests steps to prepare for an event, spread over the days left; the person corrects
 *  them, and they become tasks. */
export function PrepDialog({ planner, event, onClose }: PrepDialogProps) {
  const { flash } = useUI();
  const [steps, setSteps] = useState(() =>
    prepSteps(event, planner.data?.today ?? todayInBishkek()).map((s, i) => ({ ...s, key: i }))
  );
  const [busy, setBusy] = useState(false);
  const change = (key: number, part: { title?: string; day?: string | null }) =>
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, ...part } : s)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const drafts = steps.filter((s) => s.title.trim()).map((s) => prepDraft({ ...s, title: s.title.trim() }, event));
    if (!drafts.length) return flash('Оставьте хотя бы один шаг');
    setBusy(true);
    try {
      await planner.saveMany(drafts);
      trackFeature('planner_prep');
      flash('Шаги добавлены в планировщик');
      onClose();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
      setBusy(false);
    }
  };

  return (
    <div className="ts-modal-overlay">
      <form className="ts-task-form" role="dialog" aria-modal="true" aria-label="Подготовка" onSubmit={submit}>
        <div className="ts-task-form-head">
          <h2>Подготовка</h2>
          <button type="button" className="ts-link-remove" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
        </div>
        <p className="ts-task-hint ts-task-wrap">
          «{event.title.trim()}». Мы разложили шаги по оставшимся дням. Поправьте их, и они станут задачами.
        </p>
        {steps.map((s, i) => (
          <div className="ts-prep-step" key={s.key}>
            <input
              className="ts-input"
              aria-label={`Шаг ${i + 1}`}
              value={s.title}
              maxLength={80}
              onChange={(e) => change(s.key, { title: e.target.value })}
            />
            <DateField value={s.day ?? ''} onChange={(v) => change(s.key, { day: v || null })} />
            <button
              type="button"
              className="ts-link-remove"
              aria-label={`Убрать шаг ${i + 1}`}
              onClick={() => setSteps((prev) => prev.filter((x) => x.key !== s.key))}
            >
              ×
            </button>
          </div>
        ))}
        {steps.length < 10 && (
          <div>
            <button
              type="button"
              className="ts-btn-ghost"
              onClick={() =>
                setSteps((prev) => [...prev, { title: '', day: null, deadlineDay: null, key: Math.max(-1, ...prev.map((s) => s.key)) + 1 }])
              }
            >
              + Шаг
            </button>
          </div>
        )}
        <div className="ts-own-form-actions">
          <button className="ts-btn-outline small" disabled={busy}>
            Добавить в планировщик
          </button>
          <button type="button" className="ts-btn-ghost" disabled={busy} onClick={onClose}>
            Отмена
          </button>
        </div>
      </form>
    </div>
  );
}
