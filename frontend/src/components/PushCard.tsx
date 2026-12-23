import { useEffect, useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { installPlatform, useInstalled } from '../lib/install';
import { currentSubscription, disablePush, enablePush, pushSupported, saveSubscription } from '../lib/push';
import { trackFeature } from '../lib/tracking';

interface PushSettings {
  deadlines: boolean;
  events: boolean;
  recommendations: boolean;
  submissions: boolean;
}

/** Shape of GET /api/push. */
type PushStatus = { available: false } | { available: true; publicKey: string; settings: PushSettings };

const KINDS: { key: keyof PushSettings; label: string; hint: string }[] = [
  { key: 'deadlines', label: 'Дедлайны', hint: 'За 3 дня и за день — для избранного и календаря' },
  { key: 'events', label: 'Мероприятия завтра', hint: 'Накануне вечером — всё, что есть в вашем календаре' },
  { key: 'recommendations', label: 'Новое по интересам', hint: 'Не чаще раза в день' },
  { key: 'submissions', label: 'Мои заявки', hint: 'Когда заявку одобрят или отклонят' }
];

/** Notifications on this device, and which kinds of them to send (the latter is shared by
 *  all of the person's devices). Telegram messages are separate: see BarsCard. */
export function PushCard() {
  const { flash } = useUI();
  const installed = useInstalled();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [on, setOn] = useState(false);
  const [denied, setDenied] = useState(pushSupported && Notification.permission === 'denied');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    (async () => {
      const next = await api.get<PushStatus>('/push', { noCache: true });
      const subscription = next.available ? await currentSubscription().catch(() => null) : null;
      if (gone) return;
      setOn(!!subscription);
      setStatus(next);
      // The server may have lost it, or known it under another account.
      if (subscription) await saveSubscription(subscription);
    })().catch(() => {});
    return () => {
      gone = true;
    };
  }, []);

  if (!status?.available) return null;
  const { publicKey, settings } = status;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      flash('Не получилось. Попробуйте ещё раз');
    } finally {
      setBusy(false);
    }
  };

  const enable = () =>
    run(async () => {
      if (await enablePush(publicKey)) {
        setOn(true);
        trackFeature('notifications_toggle', 'push_on');
      } else {
        setDenied(Notification.permission === 'denied');
      }
    });

  const disable = () =>
    run(async () => {
      await disablePush();
      setOn(false);
      trackFeature('notifications_toggle', 'push_off');
    });

  const toggle = (key: keyof PushSettings) =>
    run(async () => {
      await api.patch('/push/settings', { [key]: !settings[key] });
      setStatus({ ...status, settings: { ...settings, [key]: !settings[key] } });
    });

  let body;
  if (!pushSupported) {
    let text = 'Этот браузер не поддерживает уведомления. Откройте сайт в Chrome.';
    if (installPlatform === 'ios') {
      text = installed
        ? 'Чтобы получать уведомления, обновите iOS до версии 16.4 или новее.'
        : 'На iPhone и iPad уведомления приходят только в приложение. Установите его, войдите в аккаунт и включите их там.';
    }
    body = <p className="ts-install-text">{text}</p>;
  } else if (on) {
    body = (
      <>
        {KINDS.map(({ key, label, hint }) => (
          <div className="ts-settings-row ts-bars-card-auto" key={key}>
            <span className="label">
              <span id={`push-${key}`}>{label}</span>
              <span className="ts-interest-notify-hint" id={`push-${key}-hint`}>
                {hint}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings[key]}
              aria-labelledby={`push-${key}`}
              aria-describedby={`push-${key}-hint`}
              className={`ts-switch${settings[key] ? ' on' : ''}`}
              disabled={busy}
              onClick={() => toggle(key)}
            >
              <span className="ts-switch-knob" />
            </button>
          </div>
        ))}
        <button className="ts-btn-ghost" disabled={busy} onClick={disable}>
          Отключить на этом устройстве
        </button>
      </>
    );
  } else if (denied) {
    body = (
      <p className="ts-install-text">
        Уведомления запрещены в настройках. Разрешите их для Teenage Space в настройках телефона или браузера и
        вернитесь сюда.
      </p>
    );
  } else {
    body = (
      <>
        <p className="ts-install-text">
          Напомним о дедлайнах и мероприятиях, расскажем о новом по вашим интересам. Ночью не беспокоим.
        </p>
        <button className="ts-btn-outline" disabled={busy} onClick={enable}>
          Включить уведомления
        </button>
      </>
    );
  }

  return (
    <section className="ts-account-section" id="notifications">
      <h2 className="ts-account-section-title">Уведомления</h2>
      {body}
    </section>
  );
}
