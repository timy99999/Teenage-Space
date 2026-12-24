import { useState } from 'react';
import { addDays } from '../../lib/habits';
import { DateField } from '../DateField';

interface MoveDialogProps {
  title: string;
  today: string;
  onMove: (day: string) => void;
  onClose: () => void;
}

export function MoveDialog({ title, today, onMove, onClose }: MoveDialogProps) {
  const [day, setDay] = useState('');
  const quick = [
    { label: 'Сегодня', day: today },
    { label: 'Завтра', day: addDays(today, 1) },
    { label: 'Через неделю', day: addDays(today, 7) }
  ];

  return (
    <div className="ts-modal-overlay" onClick={onClose}>
      <div className="ts-confirm-dialog" role="dialog" aria-modal="true" aria-label="Перенести" onClick={(e) => e.stopPropagation()}>
        <h3 className="ts-confirm-title">Перенести</h3>
        <p className="ts-confirm-message ts-task-wrap">{title}</p>
        <div className="ts-habit-days">
          {quick.map((q) => (
            <button key={q.label} type="button" onClick={() => onMove(q.day)}>
              {q.label}
            </button>
          ))}
        </div>
        <div className="ts-move-date">
          <DateField value={day} onChange={setDay} />
        </div>
        <div className="ts-confirm-actions">
          <button className="ts-btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="ts-btn-outline small" disabled={!day} onClick={() => onMove(day)}>
            Перенести
          </button>
        </div>
      </div>
    </div>
  );
}
