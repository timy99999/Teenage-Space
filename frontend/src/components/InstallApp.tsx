import { useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { useShare } from '../hooks/useShare';
import {
  closeInstallStatus,
  installPlatform,
  isInAppBrowser,
  isInstallOfferDue,
  openInChromeUrl,
  promptInstall,
  snoozeInstallOffer,
  useInstallStatus,
  useInstalled
} from '../lib/install';
import { trackFeature } from '../lib/tracking';
import { SITE_URL } from './Seo';

/** The link to spread: a page about the app with the download button. */
export const APP_URL = `${SITE_URL}/app`;
const ICON = '/icons/icon-192.png';

/** "Download the app": the system dialog where there is one, instructions elsewhere. */
export function InstallButton({ from, className, label }: { from: 'каталог' | 'страница' | 'профиль'; className: string; label: string }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const onInstall = async () => {
    trackFeature('app_install_click', from);
    setBusy(true);
    const opened = await promptInstall();
    setBusy(false);
    if (!opened) setHelpOpen(true);
  };

  return (
    <>
      <button className={className} onClick={onInstall} disabled={busy}>
        {label}
      </button>
      {helpOpen && <InstallHelp onClose={() => setHelpOpen(false)} />}
    </>
  );
}

export function ShareAppButton({ className }: { className: string }) {
  const share = useShare();
  return (
    <button
      className={className}
      onClick={() => {
        trackFeature('app_share');
        share({ title: 'Teenage Space', text: 'Приложение с возможностями для подростков и студентов', url: APP_URL });
      }}
    >
      Поделиться приложением
    </button>
  );
}

/** Offers the app on phones, right below the invitation to sign up. */
export function MobileInstall() {
  const installed = useInstalled();
  const [due, setDue] = useState(isInstallOfferDue);

  if (installed || !due || installPlatform === 'other') return null;

  return (
    <aside className="ts-mobile-install" aria-label="Приложение">
      <img src={ICON} alt="" width="40" height="40" />
      <p>
        <b>Приложение</b>
        Открывается в одно касание
      </p>
      <InstallButton from="каталог" className="go" label="Скачать" />
      <button
        className="fold"
        aria-label="Скрыть предложение"
        onClick={() => {
          snoozeInstallOffer(14);
          setDue(false);
        }}
      >
        ×
      </button>
    </aside>
  );
}

/** Tells what is going on after the person has agreed to install. */
export function InstallStatusDialog() {
  const status = useInstallStatus();
  if (status === 'none') return null;

  const copy = {
    loading: {
      title: 'Скачиваем приложение…',
      text: 'Обычно это занимает меньше минуты. Не закрывайте страницу: мы напишем, когда всё будет готово.'
    },
    done: {
      title: 'Готово, приложение скачано!',
      text: 'Ищите иконку Teenage Space на главном экране или среди всех приложений. Иногда она появляется через минуту.'
    },
    slow: {
      title: 'Проверьте, появилась ли иконка',
      text: 'Телефон не сообщил, чем закончилась установка. Поищите Teenage Space на главном экране и среди всех приложений. Если его нет, проверьте интернет и попробуйте скачать ещё раз.'
    }
  }[status];

  return (
    <div className="ts-modal-overlay" onClick={closeInstallStatus}>
      <div
        className="ts-modal ts-modal-standalone ts-gate-box ts-install-status"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-status-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`ts-install-icon ${status}`}>
          <img src={ICON} alt="" width="76" height="76" />
          {status === 'done' && <span aria-hidden="true">✓</span>}
        </div>
        <div role="status">
          <div className="ts-gate-title" id="install-status-title">
            {copy.title}
          </div>
          <div className="ts-gate-text">{copy.text}</div>
        </div>
        {status === 'loading' && <div className="ts-install-progress" aria-hidden="true" />}
        <div className="ts-gate-actions">
          <button className="ts-btn-outline" onClick={closeInstallStatus}>
            {status === 'loading' ? 'Скрыть' : 'Понятно'}
          </button>
          {status === 'done' && <ShareAppButton className="ts-btn-ghost" />}
        </div>
      </div>
    </div>
  );
}

export function InstallSteps() {
  return installPlatform === 'ios' ? (
    <ol className="ts-install-steps">
      <li>Нажмите «Поделиться» — квадрат со стрелкой вверх. Если его не видно, сначала нажмите «•••».</li>
      <li>Выберите «На экран „Домой“». Возможно, список нужно пролистать.</li>
      <li>Нажмите «Добавить».</li>
    </ol>
  ) : (
    <ol className="ts-install-steps">
      <li>Откройте меню браузера — обычно это «⋮».</li>
      <li>Выберите «Установить приложение» или «Добавить на главный экран».</li>
      <li>Подтвердите установку.</li>
    </ol>
  );
}

function InstallHelp({ onClose }: { onClose: () => void }) {
  const { flash } = useUI();
  const browser = installPlatform === 'ios' ? 'Safari' : 'Chrome';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(APP_URL);
      flash('Ссылка скопирована');
      onClose();
    } catch {
      flash('Не удалось скопировать ссылку');
    }
  };

  return (
    <div className="ts-modal-overlay" onClick={onClose}>
      <div
        className="ts-modal ts-modal-standalone ts-gate-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ts-gate-title" id="install-title">
          Как установить приложение
        </div>
        {isInAppBrowser ? (
          <div className="ts-gate-text">
            Сайт открыт внутри другого приложения, отсюда установить не получится.{' '}
            {installPlatform === 'android'
              ? 'Откройте его в Chrome и нажмите «Скачать» там. Если Chrome не открылся, скопируйте ссылку.'
              : `Скопируйте ссылку и откройте её в ${browser}.`}
          </div>
        ) : (
          <>
            <InstallSteps />
            <div className="ts-gate-text">
              Нет такого пункта? Скопируйте ссылку и откройте её в {browser}. Если приложение уже установлено, его
              иконка — среди остальных приложений.
            </div>
          </>
        )}
        <div className="ts-gate-actions">
          {isInAppBrowser && installPlatform === 'android' ? (
            <a className="ts-btn-outline" href={openInChromeUrl}>
              Открыть в Chrome
            </a>
          ) : (
            <button className="ts-btn-outline" onClick={onClose}>
              Понятно
            </button>
          )}
          <button className="ts-btn-ghost" onClick={copyLink}>
            Скопировать ссылку
          </button>
        </div>
      </div>
    </div>
  );
}
