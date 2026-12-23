import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { trackFeature } from '../lib/tracking';
import type { Profile } from '../types';

/** Shape of GET /api/profile/telegram-link. */
interface TelegramLinkStatus {
  /** false until the bot is configured server-side — there is nothing to link to then. */
  available: boolean;
  linked: boolean;
  telegramUsername?: string | null;
  /** The bot's own @username, used to build a t.me link for already-linked accounts. */
  botUsername?: string | null;
}

/** The profile's "Бот Барс" block: what the bot is for, linking it to this account, and
 *  permission to send matching events (profiles.notif_opt_in, which governs only that). */
export function BarsCard({ profile }: { profile: Profile }) {
  const { refreshProfile } = useAuth();
  const { flash } = useUI();
  const [telegram, setTelegram] = useState<TelegramLinkStatus | null>(null);
  const [linking, setLinking] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadTelegram = useCallback(async () => {
    // A misconfigured bot must not break the profile page: without a status the block
    // simply has no link button.
    await api
      .get<TelegramLinkStatus>('/profile/telegram-link', { noCache: true })
      .then(setTelegram)
      .catch(() => {});
  }, []);

  // Linking is finished inside Telegram, so check again whenever the person comes back.
  useEffect(() => {
    void loadTelegram();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadTelegram();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadTelegram]);

  async function linkTelegram() {
    trackFeature('telegram_link_open');
    setLinking(true);
    try {
      const { deepLink } = await api.post<{ deepLink: string }>('/profile/telegram-link');
      // Opened rather than shown: on mobile this hands straight over to the Telegram app.
      window.open(deepLink, '_blank', 'noopener');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось создать ссылку');
    } finally {
      setLinking(false);
    }
  }

  async function toggleAutoSend() {
    const next = !profile.notifOptIn;
    trackFeature('notifications_toggle', next ? 'on' : 'off');
    setSaving(true);
    try {
      await api.patch<Profile>('/profile', { notifOptIn: next });
      await refreshProfile();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить настройку');
    } finally {
      setSaving(false);
    }
  }

  const autoSend = profile.notifOptIn;
  const linked = !!telegram?.linked;

  // What still stands between "включено" and an actual message.
  let hint = 'Барс сам напишет, когда появится событие по вашим интересам и возрасту';
  if (autoSend && telegram && !linked) hint = 'Включено. Чтобы сообщения приходили, привяжите Telegram';
  else if (autoSend && profile.interests.length === 0) hint = 'Включено. Чтобы сообщения приходили, выберите интересы';

  return (
    <section className="ts-account-section" id="bars">
      <h2 className="ts-account-section-title">Бот Барс</h2>
      <p className="ts-bars-card-text">
        Барс — помощник Teenage Space в Telegram. Он находит мероприятия, гранты и волонтёрство под ваши интересы и
        возраст, помогает подготовиться и напоминает о дедлайнах.
      </p>
      <h3 className="ts-bars-card-sub">Как это работает</h3>
      <ol className="ts-bars-card-steps">
        <li>Привяжите Telegram: откроется чат с ботом, нажмите там «Старт».</li>
        <li>Напишите, что ищете, обычными словами — например, «хакатон по IT для 15 лет».</li>
        <li>Сохраняйте события в избранное и просите составить план подготовки.</li>
      </ol>

      {telegram?.available && (
        <div className="ts-settings-row">
          <span className="label">
            {linked ? 'Telegram привязан' : 'Telegram не привязан'}
            {linked && telegram.telegramUsername && (
              <span className="ts-interest-notify-hint">@{telegram.telegramUsername}</span>
            )}
          </span>
          {linked ? (
            <a
              className="ts-btn-outline small"
              href={`https://t.me/${telegram.botUsername}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Открыть бота
            </a>
          ) : (
            <button className="ts-btn-outline small" disabled={linking} onClick={linkTelegram}>
              Привязать Telegram
            </button>
          )}
        </div>
      )}
      <div className="ts-settings-row ts-bars-card-auto">
        <span className="label">
          <span id="bars-auto-label">Автоматически присылать подходящие события</span>
          <span className="ts-interest-notify-hint" id="bars-auto-hint">
            {hint}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={autoSend}
          aria-labelledby="bars-auto-label"
          aria-describedby="bars-auto-hint"
          className={`ts-switch${autoSend ? ' on' : ''}`}
          disabled={saving}
          onClick={toggleAutoSend}
        >
          <span className="ts-switch-knob" />
        </button>
      </div>
    </section>
  );
}
