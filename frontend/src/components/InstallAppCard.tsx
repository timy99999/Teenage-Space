import { installPlatform, useInstalled } from '../lib/install';
import { InstallButton, ShareAppButton } from './InstallApp';

/** The app on the account page, phones and tablets only: download it, or pass it on. */
export function InstallAppCard() {
  const installed = useInstalled();

  if (installPlatform === 'other') return null;

  return (
    <section className="ts-account-section">
      <h2 className="ts-account-section-title">Приложение</h2>
      <p className="ts-install-text">
        {installed
          ? 'Приложение у вас уже есть. Отправьте ссылку друзьям, чтобы они тоже его скачали.'
          : 'Teenage Space на главном экране телефона — открывается в одно касание.'}
      </p>
      <div className="ts-install-actions">
        {!installed && <InstallButton from="профиль" className="ts-btn-outline" label="Скачать приложение" />}
        <ShareAppButton className={installed ? 'ts-btn-outline' : 'ts-btn-ghost'} />
      </div>
    </section>
  );
}
