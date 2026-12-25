import { lazy, Suspense } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { BannedGate } from './components/BannedGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NetTroubleToast } from './components/NetTroubleToast';
import { InstallStatusDialog } from './components/InstallApp';
import { Loader } from './components/Loader';
import { Toast } from './components/Toast';
import { EventModal } from './components/EventModal';
import { NewsModal } from './components/NewsModal';
import { PolicyGate } from './components/PolicyGate';
import { PolicyNotice } from './components/PolicyNotice';
import { Seo } from './components/Seo';
import { UpdateNotice } from './components/UpdateNotice';
import { useIsMobile } from './hooks/useIsMobile';
import { useEducationTracks } from './hooks/useEducation';
import { useTrackPageView } from './hooks/useTrackPageView';
import { useNotificationClicks } from './hooks/useNotificationClicks';
import { useHeartbeat } from './hooks/useHeartbeat';
import { useAuth } from './contexts/AuthContext';
import { HomePage } from './pages/HomePage';
import { GridPage } from './pages/GridPage';
import { HOME_TITLE, HOME_DESCRIPTION, HOME_JSON_LD } from './data/homeSeo';
import {
  EDUCATION_INDEX_TITLE,
  EDUCATION_INDEX_DESCRIPTION,
  educationCollectionJsonLd,
  educationBreadcrumbJsonLd
} from './data/educationSeo';

const EducationPage = lazy(() => import('./pages/EducationPage').then((m) => ({ default: m.EducationPage })));
const ArticlePage = lazy(() => import('./pages/ArticlePage').then((m) => ({ default: m.ArticlePage })));
const EventPage = lazy(() => import('./pages/EventPage').then((m) => ({ default: m.EventPage })));
const CabinetPage = lazy(() => import('./pages/CabinetPage').then((m) => ({ default: m.CabinetPage })));
const CabinetHabitsPage = lazy(() =>
  import('./pages/CabinetHabitsPage').then((m) => ({ default: m.CabinetHabitsPage }))
);
const CabinetCalendarPage = lazy(() =>
  import('./pages/CabinetCalendarPage').then((m) => ({ default: m.CabinetCalendarPage }))
);
const CabinetPlannerPage = lazy(() =>
  import('./pages/CabinetPlannerPage').then((m) => ({ default: m.CabinetPlannerPage }))
);
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const EditAccountPage = lazy(() => import('./pages/EditAccountPage').then((m) => ({ default: m.EditAccountPage })));
const InterestsPage = lazy(() => import('./pages/InterestsPage').then((m) => ({ default: m.InterestsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PublishPage = lazy(() => import('./pages/PublishPage').then((m) => ({ default: m.PublishPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const BarsPage = lazy(() => import('./pages/BarsPage').then((m) => ({ default: m.BarsPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const UserAccountPage = lazy(() => import('./pages/UserAccountPage').then((m) => ({ default: m.UserAccountPage })));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));

const AppPage = lazy(() => import('./pages/AppPage').then((m) => ({ default: m.AppPage })));

function AppLayout() {
  const location = useLocation();
  const path = location.pathname;
  const noSidebar =
    path === '/publish' ||
    path.startsWith('/article') ||
    path === '/privacy' ||
    path.startsWith('/opportunities/event/') ||
    path.startsWith('/news/');
  useTrackPageView();
  useHeartbeat();

  return (
    <div className="ts-shell">
      {/* Site-wide fallback — react-helmet-async lets a nested page's own <Seo> (rendered
          under <Outlet /> below) override any of these tags; see components/Seo.tsx. */}
      <Seo title="Teenage Space" path={path} image="https://teenagespace.com/favicon.png" />
      {!noSidebar && <Sidebar />}
      <main className="ts-main">
        {noSidebar && (
          <button className="ts-back-btn" onClick={() => window.history.back()}>
            ←
          </button>
        )}
        <ErrorBoundary label="page" resetKey={path}>
          <Outlet />
        </ErrorBoundary>
        {!(path === '/' || path === '/news') && <div className="ts-footer" />}
      </main>
      <ErrorBoundary label="event-modal" resetKey={path} fallback={() => null}>
        <EventModal />
      </ErrorBoundary>
      <ErrorBoundary label="news-modal" resetKey={path} fallback={() => null}>
        <NewsModal />
      </ErrorBoundary>
      <PolicyGate />
      <PolicyNotice />
      <UpdateNotice />
      <InstallStatusDialog />
      <NetTroubleToast />
      <Toast />
      <BottomNav />
    </div>
  );
}

function HomeGate() {
  const isMobile = useIsMobile();
  // Раньше мобильная ветка делала <Navigate to="/opportunities" replace />, и это
  // выбивало главную из поиска: Google индексирует mobile-first, его основной
  // краулер получал на "/" клиентский редирект, а на /opportunities — canonical
  // на /opportunities, так что "/" оставался «страницей с переадресацией» и в
  // выдачу вместо главной попадали случайные внутренние страницы.
  // Теперь мобильная версия рендерит тот же каталог, но URL и canonical — "/".
  if (isMobile) {
    return (
      <GridPage
        mode="opps"
        seo={{ title: HOME_TITLE, description: HOME_DESCRIPTION, path: '/', jsonLd: HOME_JSON_LD }}
      />
    );
  }
  return <HomePage />;
}

/** Real, indexable hub for "/education" — was <Navigate to first track /> before, which meant
 *  "/education" never rendered its own title/description and only ever showed up to
 *  Google as a redirect (same trap the homepage was in — see HomeGate above). */
function EducationIndex() {
  const { tracks } = useEducationTracks();
  if (tracks.length === 0) return null;
  return (
    <div className="ts-edu-page">
      <Seo
        title={EDUCATION_INDEX_TITLE}
        description={EDUCATION_INDEX_DESCRIPTION}
        path="/education"
        jsonLd={[
          educationCollectionJsonLd({
            name: EDUCATION_INDEX_TITLE,
            description: EDUCATION_INDEX_DESCRIPTION,
            path: '/education',
            itemNames: tracks.map((t) => t.title)
          }),
          educationBreadcrumbJsonLd([
            { name: 'Teenage Space', path: '/' },
            { name: 'Образование', path: '/education' }
          ])
        ]}
      />
      <h1 className="ts-edu-title">{EDUCATION_INDEX_TITLE}</h1>
      <div className="ts-edu-intro">{EDUCATION_INDEX_DESCRIPTION}</div>
      <div className="ts-material-list">
        {tracks.map((t, i) => (
          <Link key={t.id} className="ts-material-row" to={`/education/${t.id}`}>
            <span className="ts-material-n">{String(i + 1).padStart(2, '0')}</span>
            <span className="ts-material-title">{t.title}</span>
            <span className="ts-material-meta">{t.intro}</span>
            <span className="ts-material-arrow">→</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const { banInfo } = useAuth();
  useNotificationClicks();

  // No top-level wait on auth here: that would block every public page (home,
  // catalog, event/news detail) behind a Supabase session round-trip. Pages that
  // actually need auth to decide anything check `loading` themselves instead.
  if (banInfo) return <BannedGate info={banInfo} />;

  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/auth" element={<AuthShell />} />
        <Route path="/" element={<AppLayout />}>
          <Route index element={<HomeGate />} />
          {/* "Новости" временно скрыты: вернуть = раскомментировать маршруты, пункты в Sidebar/BottomNav и sitemap */}
          <Route path="news" element={<Navigate to="/" replace />} />
          <Route path="news/:id" element={<Navigate to="/" replace />} />
          <Route path="opportunities" element={<GridPage mode="opps" />} />
          <Route path="opportunities/event/:id" element={<EventPage />} />
          <Route path="opportunities/:category" element={<GridPage mode="opps" />} />
          <Route path="favorites" element={<GridPage mode="fav" />} />
          {/* временно скрыто: страница голосования — /vote попадает на catch-all (404)
          <Route path="vote" element={<GridPage mode="vote" />} /> */}
          <Route path="education" element={<EducationIndex />} />
          <Route path="education/:trackId" element={<EducationPage />} />
          <Route path="article/:id" element={<ArticlePage />} />
          <Route path="cabinet" element={<CabinetPage />}>
            <Route index element={<Navigate to="/cabinet/calendar" replace />} />
            <Route path="calendar" element={<CabinetCalendarPage />} />
            <Route path="habits" element={<CabinetHabitsPage />} />
            <Route path="planner" element={<CabinetPlannerPage />} />
          </Route>
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/edit" element={<EditAccountPage />} />
          <Route path="profile/interests" element={<InterestsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="publish" element={<PublishPage />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="bars" element={<BarsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="users/:id" element={<UserAccountPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="app" element={<AppPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function AuthShell() {
  return (
    <div className="ts-shell">
      <main className="ts-main">
        <button className="ts-back-btn" onClick={() => window.history.back()}>
          ←
        </button>
        <AuthPage />
      </main>
      <NetTroubleToast />
      <Toast />
    </div>
  );
}
