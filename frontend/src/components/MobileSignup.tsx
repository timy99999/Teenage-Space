import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

// sessionStorage: folded for this visit only, the next one starts with the full card.
const FOLDED_KEY = 'ts-signup-folded';

function wasFolded(): boolean {
  try {
    return sessionStorage.getItem(FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Invites guests to sign up, under the top bar on phones. The cross folds it into a thin
 *  line that opens it again. */
export function MobileSignup() {
  const navigate = useNavigate();
  const [folded, setFolded] = useState(wasFolded);

  const fold = (next: boolean) => {
    setFolded(next);
    try {
      if (next) sessionStorage.setItem(FOLDED_KEY, '1');
      else sessionStorage.removeItem(FOLDED_KEY);
    } catch {
      // storage blocked
    }
  };

  if (folded) {
    return (
      <button className="ts-mobile-signup-folded" aria-expanded={false} onClick={() => fold(false)}>
        Создать аккаунт
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M1 1.5l5 5 5-5" />
        </svg>
      </button>
    );
  }

  return (
    <aside className="ts-mobile-signup" aria-label="Регистрация">
      <p>Сохраняйте мероприятия и получайте рекомендации</p>
      <button className="fold" aria-label="Скрыть предложение" onClick={() => fold(true)}>
        ×
      </button>
      <button className="go" onClick={() => navigate('/auth', { state: { view: 'reg1' } })}>
        Зарегистрироваться
      </button>
    </aside>
  );
}
