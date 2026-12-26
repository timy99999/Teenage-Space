import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

/** When the policy last changed. Bump it, together with the date and `CHANGES`, on every
 *  edit users should hear about. */
const POLICY_UPDATED_AT = '2026-12-26T09:00:00Z';
const CHANGES = 'Теперь можно сообщить об ошибке в карточке мероприятия: администраторы увидят ваше имя и текст сообщения, а после проверки оно удаляется. Ещё в личном кабинете появился планировщик: задачи, цели, расписание уроков, таймер помодоро и утренний план. Мы описали, какие данные он хранит и как долго, что видно в напоминаниях, если вы их включили, и как задачи добавляет бот «Барс». Кроме того, если вы пришли по нашей рекламной ссылке, мы запоминаем её метку, чтобы понимать, какая реклама работает. И добавили в список поставщиков Resend: через него приходят письма с кодами.';

/** In the account's metadata, so that other devices know too. */
const SEEN_FIELD = 'policy_seen';
const SEEN_KEY = 'ts-policy-seen';

function wasSeenHere(userId: string): boolean {
  try {
    return localStorage.getItem(`${SEEN_KEY}:${userId}`) === POLICY_UPDATED_AT;
  } catch {
    return false;
  }
}

function markSeen(userId: string) {
  try {
    localStorage.setItem(`${SEEN_KEY}:${userId}`, POLICY_UPDATED_AT);
  } catch {
    // storage blocked
  }
  supabase.auth.updateUser({ data: { [SEEN_FIELD]: POLICY_UPDATED_AT } }).catch(() => {});
}

/** Tells people who accepted an earlier version of the policy that it has changed: once per
 *  account, counted when it appears, whether or not they respond. Those who never accepted
 *  one get PolicyGate instead. */
export function PolicyNotice() {
  const { session, profile } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [shownTo, setShownTo] = useState<string | null>(null);
  const checked = useRef<string | null>(null);

  const userId = session && profile ? profile.id : null;
  const outdated =
    !!profile?.policyAcceptedAt && new Date(profile.policyAcceptedAt) < new Date(POLICY_UPDATED_AT);
  const onPolicyPage = pathname === '/privacy';

  useEffect(() => {
    if (!userId || !outdated || onPolicyPage || checked.current === userId) return;
    checked.current = userId;
    // Asked from the server: the session kept in this browser may not know yet that the
    // notice was shown on another device.
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        checked.current = null; // no answer: try again on the next page
        return;
      }
      if (data.user.user_metadata?.[SEEN_FIELD] === POLICY_UPDATED_AT) return;
      // Closed in this browser before the account kept track: just record it.
      if (!wasSeenHere(userId)) setShownTo(userId);
      markSeen(userId);
    });
  }, [userId, outdated, onPolicyPage, pathname]);

  if (!userId || shownTo !== userId || onPolicyPage) return null;

  const close = () => setShownTo(null);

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
