import { useState, type FormEvent } from 'react';
import type { PersonalEvent } from '../types';
import { useUI } from '../contexts/UIContext';

const PRESETS = ['#7c3aed', '#2563eb', '#0d9488', '#16a34a', '#facc15', '#f97316', '#dc2626', '#ec4899'];

interface PersonalEventFormProps {
  day: string;
  /** Editing this one; creating when absent. */
  initial?: PersonalEvent;
  onSave: (event: Omit<PersonalEvent, 'id'> & { id?: string }) => Promise<void>;
  onClose: () => void;
}

export function PersonalEventForm({ day, initial, onSave, onClose }: PersonalEventFormProps) {
  const { flash } = useUI();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [time, setTime] = useState(initial?.time ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [color, setColor] = useState(initial?.color ?? PRESETS[0]);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      flash('Введите название');
      return;
    }
    setBusy(true);
    try {
      await onSave({ id: initial?.id, day, time: time || null, title: title.trim(), description: description.trim(), color });
      flash(initial ? 'Изменения сохранены' : 'Мероприятие добавлено');
      onClose();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
      setBusy(false);
    }
  }

  return (
    <form className="ts-own-form" onSubmit={onSubmit}>
      <div className="ts-own-form-row">
        <label className="grow">
          <span className="ts-field-label">Название</span>
          <input className="ts-input" value={title} maxLength={120} autoFocus onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          <span className="ts-field-label">Время</span>
          <input type="time" className="ts-input" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <label>
        <span className="ts-field-label">Описание</span>
        <textarea className="ts-textarea" rows={3} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div>
        <div className="ts-field-label">Цвет</div>
        <div className="ts-own-colors" role="group" aria-label="Цвет">
          {PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              className={`ts-own-color${c === color ? ' on' : ''}`}
              style={{ background: c }}
              aria-label={`Цвет ${c}`}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
            />
          ))}
          <label className={`ts-own-color-any${PRESETS.includes(color) ? '' : ' on'}`}>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            Любой цвет
          </label>
        </div>
      </div>
      <div className="ts-own-form-actions">
        <button className="ts-btn-outline small" disabled={busy}>
          {initial ? 'Сохранить' : 'Добавить'}
        </button>
        <button type="button" className="ts-btn-ghost" disabled={busy} onClick={onClose}>
          Отмена
        </button>
      </div>
    </form>
  );
}
