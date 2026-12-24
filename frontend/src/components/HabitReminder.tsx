import { useCallback, useEffect, useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import type { Remind } from '../lib/habits';
import { installPlatform } from '../lib/install';
import { currentSubscription, enablePush, pushSupported } from '../lib/push';
import { trackFeature } from '../lib/tracking';

interface HabitReminderProps {
  remind: Remind;
  onChange: (remind: Remind) => Promise<void>;
}

const CHANNELS: { key: Exclude<Remind, 'off'>; label: string }[] = [
  { key: 'push', label: 'Уведомление от сайта' },
  { key: 'bot', label: 'Бот Барс в Telegram' }
];

/** «Напоминать заполнить таблицу»: on or off, who reminds, and what is still missing for
 *  the reminder to arrive. */
export function HabitReminder({ remind, onChange }: HabitReminderProps) {
  const { flash } = useUI();
  const [busy, setBusy] = useState(false);
  const [telegram, setTelegram] = useState<{ available: boolean; linked: boolean } | null>(null);
  const [push, setPush] = useState<{ publicKey: string | null; on: boolean } | null>(null);

  const check = useCallback(() => {
    api
      .get<{ available: boolean; linked: boolean }>('/profile/telegram-link', { noCache: true })
      .then(setTelegram)
      .catch(() => {});
    Promise.all([api.get<{ available: boolean; publicKey?: string }>('/push', { noCache: true }), currentSubscription()])
      .then(([status, subscription]) => setPush({ publicKey: status.publicKey ?? null, on: !!subscription }))
      .catch(() => {});
  }, []);

  // Linking is finished inside Telegram, so look again when the person comes back.
  const on = remind !== 'off';
  useEffect(() => {
    if (!on) return;
    check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [on, check]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не получилось. Попробуйте ещё раз');
    } finally {
      setBusy(false);
    }
  };

  const linkTelegram = () =>
    run(async () => {
      trackFeature('telegram_link_open');
      const { deepLink } = await api.post<{ deepLink: string }>('/profile/telegram-link');
      window.open(deepLink, '_blank', 'noopener');
    });

  const allowPush = (publicKey: string) =>
    run(async () => {
      if (await enablePush(publicKey)) {
        trackFeature('notifications_toggle', 'push_on');
        setPush({ publicKey, on: true });
      } else {
        flash('Разрешите уведомления для Teenage Space в настройках браузера');
      }
    });

  let missing = null;
  if (remind === 'bot' && telegram && !telegram.linked) {
    missing = telegram.available ? (
      <>
        <span>Чтобы бот мог написать, привяжите Telegram.</span>
        <button className="ts-btn-outline small" disabled={busy} onClick={linkTelegram}>
          Привязать Telegram
        </button>
      </>
    ) : (
      <span>Бот сейчас недоступен. Выберите уведомление от сайта.</span>
    );
  } else if (remind === 'push' && push && !push.on) {
    if (!push.publicKey) {
      missing = <span>Уведомления сайта сейчас недоступны. Выберите бота.</span>;
    } else if (!pushSupported) {
      missing = (
        <span>
          {installPlatform === 'ios'
            ? 'На iPhone и iPad уведомления приходят только в приложение: установите его в профиле и включите их там.'
            : 'Этот браузер не поддерживает уведомления. Откройте сайт в Chrome или выберите бота.'}
        </span>
      );
    } else {
      const key = push.publicKey;
      missing = (
        <>
          <span>На этом устройстве уведомления выключены.</span>
          <button className="ts-btn-outline small" disabled={busy} onClick={() => allowPush(key)}>
            Включить уведомления
          </button>
        </>
      );
    }
  }

  return (
    <section className="ts-habit-remind">
      <div className="ts-settings-row ts-bars-card-auto">
        <span className="label">
          <span id="habit-remind">Напоминать заполнить таблицу</span>
          <span className="ts-interest-notify-hint" id="habit-remind-hint">
            В 21:00 по Бишкеку, только если за сегодня отмечено не всё
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="habit-remind"
          aria-describedby="habit-remind-hint"
          className={`ts-switch${on ? ' on' : ''}`}
          disabled={busy}
          onClick={() => run(() => onChange(on ? 'off' : 'push'))}
        >
          <span className="ts-switch-knob" />
        </button>
      </div>
      {on && (
        <div className="ts-habit-days" role="group" aria-label="Кто напоминает">
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              type="button"
              className={remind === c.key ? 'on' : ''}
              aria-pressed={remind === c.key}
              disabled={busy}
              onClick={() => remind !== c.key && run(() => onChange(c.key))}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {missing && <div className="ts-habit-missing">{missing}</div>}
    </section>
  );
}
