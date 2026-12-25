import { Link } from 'react-router-dom';
import { InstallButton, InstallSteps, ShareAppButton } from '../components/InstallApp';
import { Seo, SITE_URL } from '../components/Seo';
import seo from '../data/appSeo.json';
import { installPlatform, isInAppBrowser, useInstalled } from '../lib/install';

/** /app: the link people pass around to spread the app. Its preview in messengers comes
 *  from app.html, see vite.config.ts. */
export function AppPage() {
  const installed = useInstalled();

  return (
    <div className="ts-app-page">
      <Seo title="Скачать приложение" description={seo.description} path="/app" image={`${SITE_URL}/icons/icon-512.png`} />
      <img className="ts-app-icon" src="/icons/icon-192.png" alt="" width="112" height="112" />
      <h1 className="ts-page-title">Teenage Space</h1>
      <p className="lead">Конкурсы, олимпиады, волонтёрство и стажировки в одном приложении</p>

      {installed ? (
        <>
          <p>Приложение у вас уже есть. Отправьте ссылку друзьям!</p>
          <ShareAppButton className="ts-app-main" />
        </>
      ) : installPlatform === 'other' ? (
        <>
          <p>
            Приложение ставится на телефон. Откройте на нём <b>teenagespace.com/app</b> или отправьте ссылку себе.
          </p>
          <ShareAppButton className="ts-app-main" />
        </>
      ) : (
        <>
          <InstallButton from="страница" className="ts-app-main" label="Скачать приложение" />
          {installPlatform === 'ios' && !isInAppBrowser && (
            <div className="ts-app-steps">
              <b>На iPhone это три шага</b>
              <InstallSteps />
            </div>
          )}
          <ShareAppButton className="ts-btn-ghost" />
        </>
      )}

      <ul>
        <li>Открывается с главного экрана в одно касание</li>
        <li>Напоминает о дедлайнах, если включить уведомления</li>
        <li>Бесплатно, без App Store и Google Play</li>
      </ul>
      <Link to="/opportunities">Сначала посмотреть возможности</Link>
    </div>
  );
}
