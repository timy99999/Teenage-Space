import { useEffect } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Loader } from '../components/Loader';
import { Seo } from '../components/Seo';
import { useAuth } from '../contexts/AuthContext';
import { trackFeature } from '../lib/tracking';

/** Pages of the personal cabinet, in header order. A new one also needs its <Route>
 *  under "cabinet" in App.tsx. */
const TABS = [
  { to: '/cabinet/calendar', label: 'Календарь' },
  { to: '/cabinet/habits', label: 'Привычки' },
  { to: '/cabinet/planner', label: 'Планировщик' }
];

export function CabinetPage() {
  const { session, loading } = useAuth();
  const loggedIn = !!session;
  // 'calendar' for /cabinet/calendar; empty on /cabinet itself, which only redirects.
  const page = useLocation().pathname.split('/')[2] ?? '';

  useEffect(() => {
    if (loggedIn && page) trackFeature('cabinet_open', page);
  }, [loggedIn, page]);

  if (loading) return <Loader />;
  if (!session) return <Navigate to="/auth" replace />;

  return (
    <div className="ts-grid-page ts-grid-page-compact ts-cabinet">
      <Seo title="Личный кабинет" path="/cabinet" noindex />
      <header className="ts-cabinet-header">
        <nav aria-label="Личный кабинет">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} className={({ isActive }) => `ts-cabinet-tab${isActive ? ' active' : ''}`}>
              {t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
