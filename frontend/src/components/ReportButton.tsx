import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import type { EventItem } from '../types';

/** «Сообщить об ошибке» under an opened event: the text goes to admins, to the «Проверка» page. */
export function ReportButton({ event }: { event: EventItem }) {
  const { flash } = useUI();
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  // Kept here, so closing the window by accident does not lose the text.
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  // Off the site already: nobody would fix it.
  if (event.archived) return null;

  function start() {
    if (session) setOpen(true);
    else flash('Войдите или создайте аккаунт, чтобы сообщить об ошибке');
  }

  const close = () => setOpen(false);

  async function send() {
    setSending(true);
    try {
      await api.post(`/events/${event.id}/reports`, { message: message.trim() });
      flash('Спасибо! Мы проверим карточку');
      setMessage('');
      close();
    } catch {
      flash('Не удалось отправить. Попробуйте чуть позже');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button type="button" className="ts-report-btn" onClick={start}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 21V4M5 4h12l-2 4 2 4H5" />
        </svg>
        Сообщить об ошибке
      </button>
      {open &&
        createPortal(
          <div className="ts-modal-overlay" onClick={close}>
            <div
              className="ts-confirm-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Сообщить об ошибке"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="ts-confirm-title">Сообщить об ошибке</h3>
              <p className="ts-confirm-message">{event.title}</p>
              <div className="ts-check-form">
                <textarea
                  className="ts-textarea"
                  rows={4}
                  maxLength={1000}
                  autoFocus
                  placeholder="Что не так? Например: неверная дата или не открывается ссылка"
                  aria-label="Что не так"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <span className="ts-interest-notify-hint">Администраторы увидят ваше имя и сообщение</span>
              </div>
              <div className="ts-confirm-actions">
                <button className="ts-btn-ghost" onClick={close}>
                  Отмена
                </button>
                <button className="ts-btn-outline small" disabled={sending || !message.trim()} onClick={send}>
                  {sending ? 'Отправляю...' : 'Отправить'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
