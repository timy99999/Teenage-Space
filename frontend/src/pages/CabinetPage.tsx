import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { Loader } from '../components/Loader';
import { Seo } from '../components/Seo';
import { useAuth } from '../contexts/AuthContext';

/** Pages of the personal cabinet, in header order. A new one also needs its <Route>
 *  under "cabinet" in App.tsx. */
const TABS = [{ to: '/cabinet/calendar', label: 'Календарь' }];

export function CabinetPage() {
  const { session, loading } = useAuth();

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
