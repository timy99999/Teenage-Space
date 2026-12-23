import { useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { installPlatform, isInAppBrowser, promptInstall, useInstalled } from '../lib/install';

/** "Download the app" on the account page: phones and tablets only, hidden inside the app. */
export function InstallAppCard() {
  const installed = useInstalled();
  const [helpOpen, setHelpOpen] = useState(false);

  if (installed || installPlatform === 'other') return null;

  const onInstall = async () => {
    if (!(await promptInstall())) setHelpOpen(true);
  };

  return (
    <section className="ts-account-section">
      <h2 className="ts-account-section-title">Приложение</h2>
      <p className="ts-install-text">Teenage Space на главном экране телефона — открывается в одно касание.</p>
      <button className="ts-btn-outline" onClick={onInstall}>
        Скачать приложение
      </button>
      {helpOpen && <InstallHelp onClose={() => setHelpOpen(false)} />}
    </section>
  );
}

function InstallHelp({ onClose }: { onClose: () => void }) {
  const { flash } = useUI();
  const browser = installPlatform === 'ios' ? 'Safari' : 'Chrome';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/profile`);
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
            Сайт открыт внутри другого приложения, отсюда установить не получится. Скопируйте ссылку и откройте её в{' '}
            {browser}.
          </div>
        ) : (
          <>
            {installPlatform === 'ios' ? (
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
            )}
            <div className="ts-gate-text">
              Нет такого пункта? Скопируйте ссылку и откройте её в {browser}. Если приложение уже установлено, его
              иконка — среди остальных приложений.
            </div>
          </>
        )}
        <div className="ts-gate-actions">
          <button className="ts-btn-outline" onClick={onClose}>
            Понятно
          </button>
          <button className="ts-btn-ghost" onClick={copyLink}>
            Скопировать ссылку
          </button>
        </div>
      </div>
    </div>
  );
}
