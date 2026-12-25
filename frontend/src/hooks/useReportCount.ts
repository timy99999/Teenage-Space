import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';

const CHANGED_EVENT = 'ts:reports-changed';

/** Call after dealing with a report, so the numbers in the menus follow. */
export const reportsChanged = () => window.dispatchEvent(new Event(CHANGED_EVENT));

/** Reports from visitors waiting on the «Проверка» page; 0 for those with no access to it. */
export function useReportCount(): number {
  const { hasPerm } = useAuth();
  const allowed = hasPerm('checks');
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!allowed) {
      setCount(0);
      return;
    }
    let stale = false;
    const load = () => {
      if (document.hidden) return;
      api
        .get<{ count: number }>('/admin/checks/reports/count', { noCache: true })
        .then((r) => !stale && setCount(r.count))
        .catch(() => {});
    };
    load();
    window.addEventListener(CHANGED_EVENT, load);
    document.addEventListener('visibilitychange', load);
    return () => {
      stale = true;
      window.removeEventListener(CHANGED_EVENT, load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [allowed]);

  return count;
}
