import { useState } from 'react';
import { useUpdateAvailable } from '../hooks/useUpdateAvailable';

/** Offers a reload when a new version is out. Never reloads by itself: someone may be
 *  halfway through a form. */
export function UpdateNotice() {
  const available = useUpdateAvailable();
  const [closed, setClosed] = useState(false);

  if (!available || closed) return null;

  return (
    <section className="ts-policy-notice" role="status">
      <div className="title">Вышло обновление</div>
      <p>Обновите страницу, чтобы получить новую версию Teenage Space.</p>
      <div className="actions">
        <button className="ts-btn-outline small" onClick={() => window.location.reload()}>
          Обновить
        </button>
        <button className="ts-btn-ghost" onClick={() => setClosed(true)}>
          Позже
        </button>
      </div>
    </section>
  );
}
