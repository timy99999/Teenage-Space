import { useState, type FormEvent } from 'react';
import { useUI } from '../contexts/UIContext';
import type { HabitDraft } from '../hooks/useHabits';
import { EVERY_DAY, freeColor, WEEKDAYS, WEEKDAYS_SHORT } from '../lib/habits';

interface HabitFormProps {
  title: string;
  submitLabel: string;
  /** Editing this one habit; naming new ones when absent. */
  initial?: HabitDraft;
  /** How many can be added. */
  room?: number;
  /** Colours of the habits there already are. */
  taken?: number[];
  onSubmit: (habits: HabitDraft[]) => Promise<void>;
  onCancel: () => void;
  onRemove?: () => void;
}

const COLOR_NAMES = ['Фиолетовый', 'Оранжевый', 'Бирюзовый', 'Розовый', 'Жёлтый', 'Зелёный', 'Синий'];

const blank = (taken: number[]): HabitDraft => ({ title: '', weekdays: EVERY_DAY, color: freeColor(taken) });

export function HabitForm({ title, submitLabel, initial, room = 1, taken = [], onSubmit, onCancel, onRemove }: HabitFormProps) {
  const { flash } = useUI();
  const [habits, setHabits] = useState<HabitDraft[]>([initial ?? blank(taken)]);
  const [busy, setBusy] = useState(false);

  const patch = (i: number, change: Partial<HabitDraft>) =>
    setHabits((prev) => prev.map((h, j) => (j === i ? { ...h, ...change } : h)));

  const toggleDay = (i: number, day: number) => {
    const { weekdays } = habits[i];
    patch(i, { weekdays: weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day].sort() });
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const named = habits.map((h) => ({ ...h, title: h.title.trim() })).filter((h) => h.title);
    if (!named.length) return flash('Введите название привычки');
    if (named.some((h) => !h.weekdays.length)) return flash('Выберите хотя бы один день недели');
    setBusy(true);
    try {
      await onSubmit(named);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
      setBusy(false);
    }
  }

  return (
    <form className="ts-own-form ts-habit-form" onSubmit={submit}>
      <h2>{title}</h2>
      {habits.map((h, i) => (
        <div className="ts-habit-draft" key={i}>
          <div className="ts-habit-draft-name">
            <input
              className="ts-input"
              placeholder="Например, читать 20 минут"
              aria-label="Название привычки"
              value={h.title}
              maxLength={60}
              autoFocus={i === habits.length - 1}
              onChange={(e) => patch(i, { title: e.target.value })}
            />
            {habits.length > 1 && (
              <button
                type="button"
                className="ts-link-remove"
                aria-label="Убрать привычку"
                onClick={() => setHabits((prev) => prev.filter((_, j) => j !== i))}
              >
                ×
              </button>
            )}
          </div>
          <div className="ts-habit-days" role="group" aria-label="Дни недели">
            <button
              type="button"
              className={h.weekdays.length === 7 ? 'on' : ''}
              aria-pressed={h.weekdays.length === 7}
              onClick={() => patch(i, { weekdays: h.weekdays.length === 7 ? [] : EVERY_DAY })}
            >
              Каждый день
            </button>
            {EVERY_DAY.map((d) => (
              <button
                key={d}
                type="button"
                className={h.weekdays.includes(d) ? 'on' : ''}
                aria-pressed={h.weekdays.includes(d)}
                aria-label={WEEKDAYS[d - 1]}
                onClick={() => toggleDay(i, d)}
              >
                {WEEKDAYS_SHORT[d - 1]}
              </button>
            ))}
          </div>
          <div className="ts-own-colors" role="group" aria-label="Цвет">
            {COLOR_NAMES.map((name, c) => (
              <button
                key={name}
                type="button"
                className={`ts-own-color${h.color === c + 1 ? ' on' : ''}`}
                style={{ background: `var(--ts-habit-${c + 1})` }}
                aria-label={name}
                aria-pressed={h.color === c + 1}
                onClick={() => patch(i, { color: c + 1 })}
              />
            ))}
          </div>
        </div>
      ))}
      {initial && <div className="ts-hint">Если поменять дни недели, прошлые дни и серия пересчитаются по новым.</div>}
      {!initial && habits.length < room && (
        <button type="button" className="ts-btn-ghost ts-habit-more" onClick={() => setHabits((prev) => [...prev, blank([...taken, ...prev.map((h) => h.color)])])}>
          + Ещё привычка
        </button>
      )}
      <div className="ts-own-form-actions">
        <button className="ts-btn-outline small" disabled={busy}>
          {submitLabel}
        </button>
        <button type="button" className="ts-btn-ghost" disabled={busy} onClick={onCancel}>
          Отмена
        </button>
        {onRemove && (
          <button type="button" className="ts-btn-outline small danger" disabled={busy} onClick={onRemove}>
            Удалить привычку
          </button>
        )}
      </div>
    </form>
  );
}
