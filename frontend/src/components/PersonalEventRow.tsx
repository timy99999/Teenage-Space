import { useState } from 'react';
import type { PersonalEvent } from '../types';
import { useUI } from '../contexts/UIContext';
import { customColor } from '../data/constants';
import { ConfirmDialog } from './ConfirmDialog';

interface PersonalEventRowProps {
  event: PersonalEvent;
  onEdit: () => void;
  onRemove: () => Promise<void>;
}

/** The user's own entry under the calendar — the counterpart of EventRow. */
export function PersonalEventRow({ event, onEdit, onRemove }: PersonalEventRowProps) {
  const { flash } = useUI();
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    setConfirming(false);
    try {
      await onRemove();
      flash('Мероприятие удалено');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось удалить');
    }
  }

  return (
    <article className="ts-event-row own" id={`calendar-event-${event.id}`} style={customColor(event.color)}>
      <div className="ts-event-row-kicker">
        <span>Моё мероприятие</span>
        {event.time && <span>{event.time}</span>}
      </div>
      <h3 className="ts-event-row-title">{event.title}</h3>
      {event.description && <p className="ts-modal-desc">{event.description}</p>}
      <div className="ts-modal-actions">
        <button className="ts-btn-outline small" onClick={onEdit}>
          Изменить
        </button>
        <button className="ts-btn-ghost" onClick={() => setConfirming(true)}>
          Удалить
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Удалить мероприятие?"
          message={`«${event.title}» исчезнет из вашего календаря.`}
          confirmLabel="Удалить"
          danger
          onConfirm={remove}
          onCancel={() => setConfirming(false)}
        />
      )}
    </article>
  );
}
