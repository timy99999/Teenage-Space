import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

/** When the policy last changed. Bump it, together with the date and `CHANGES`, on every
 *  edit users should hear about. */
const POLICY_UPDATED_AT = '2026-12-23T15:32:00Z';
const CHANGES = 'Мы описали, какие данные нужны для push-уведомлений и как они доставляются. Уведомления включаются только по вашему желанию.';

const SEEN_KEY = 'ts-policy-seen';

function wasSeen(userId: string): boolean {
  try {
    return localStorage.getItem(`${SEEN_KEY}:${userId}`) === POLICY_UPDATED_AT;
  } catch {
    return false;
  }
}

/** Tells people who accepted an earlier version of the policy that it has changed: until
 *  they respond, once per browser. Those who never accepted one get PolicyGate instead. */
export function PolicyNotice() {
  const { session, profile } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Also covers browsers without storage: at least it stays closed until a reload.
  const [closed, setClosed] = useState(false);

  if (closed || !session || !profile?.policyAcceptedAt || pathname === '/privacy') return null;
  if (new Date(profile.policyAcceptedAt) >= new Date(POLICY_UPDATED_AT) || wasSeen(profile.id)) return null;

  const close = () => {
    try {
      localStorage.setItem(`${SEEN_KEY}:${profile.id}`, POLICY_UPDATED_AT);
    } catch {
      // storage blocked
    }
    setClosed(true);
  };

  return (
    <section className="ts-policy-notice" aria-label="Обновление политики конфиденциальности">
      <div className="title">Мы обновили Политику конфиденциальности</div>
      <p>{CHANGES}</p>
      <div className="actions">
        <button className="ts-btn-outline small" onClick={close}>
          Понятно
        </button>
        <button
          className="ts-btn-ghost"
          onClick={() => {
            close();
            navigate('/privacy');
          }}
        >
          Прочитать
        </button>
      </div>
    </section>
  );
}
