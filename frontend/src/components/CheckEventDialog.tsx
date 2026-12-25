import { useEffect, useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import type { CheckKind, EventItem } from '../types';

export const CHECK_KINDS: { key: CheckKind; label: string }[] = [
  { key: 'duplicate', label: 'Совпадения' },
  { key: 'missing', label: 'Не хватает инфы' },
  { key: 'misinfo', label: 'Дизинфа' },
  { key: 'links', label: 'Нерабочие ссылки' }
];

interface CheckEventDialogProps {
  event: EventItem;
  onClose: () => void;
  onSaved?: () => void;
}

/** Sends a published event to the «Проверка» page, or changes what it was sent with. */
export function CheckEventDialog({ event, onClose, onSaved }: CheckEventDialogProps) {
  const { flash } = useUI();
  /** null until the current state is loaded, so saving cannot overwrite it unseen. */
  const [kinds, setKinds] = useState<CheckKind[] | null>(null);
  const [comment, setComment] = useState('');
  const [wasSent, setWasSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let stale = false;
    api
      .get<{ kinds: CheckKind[]; comment: string }>(`/admin/checks/${event.id}`, { noCache: true })
      .then((c) => {
        if (stale) return;
        setKinds(c.kinds);
        setComment(c.comment);
        setWasSent(c.kinds.length > 0);
      })
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [event.id]);

  async function save() {
    if (!kinds) return;
    setSaving(true);
    try {
      await api.put(`/admin/checks/${event.id}`, { kinds, comment });
      flash(kinds.length ? 'Отправлено на проверку' : 'Снято с проверки');
      onSaved?.();
      onClose();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
      setSaving(false);
    }
  }

  return (
    <div className="ts-modal-overlay" onClick={onClose}>
      <div className="ts-confirm-dialog" role="dialog" aria-label="На проверку" onClick={(e) => e.stopPropagation()}>
        <h3 className="ts-confirm-title">На проверку</h3>
        <p className="ts-confirm-message">{event.title}</p>
        {!kinds ? (
          <p className="ts-confirm-message">{failed ? 'Не удалось загрузить. Закройте окно и попробуйте ещё раз.' : 'Загрузка...'}</p>
        ) : (
          <div className="ts-check-form">
            {CHECK_KINDS.map((k) => (
              <label key={k.key}>
                <input
                  type="checkbox"
                  checked={kinds.includes(k.key)}
                  onChange={(e) => setKinds(e.target.checked ? [...kinds, k.key] : kinds.filter((x) => x !== k.key))}
                />
                {k.label}
              </label>
            ))}
            <textarea
              className="ts-textarea"
              rows={3}
              maxLength={1000}
              placeholder="Комментарий (необязательно)"
              aria-label="Комментарий"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
        )}
        <div className="ts-confirm-actions">
          <button className="ts-btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button className="ts-btn-outline small" disabled={saving || !kinds || (!kinds.length && !wasSent)} onClick={save}>
            {wasSent && !kinds?.length ? 'Снять с проверки' : 'Сохранить'}
          </button>
        </div>
      </div>
    </div>
  );
}
