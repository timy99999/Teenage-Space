import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { addDays, markKey, type HabitWeek, type Remind } from '../lib/habits';
import { trackFeature } from '../lib/tracking';

export type HabitDraft = { title: string; weekdays: number[] };

/** The habit tracker, one week at a time. `create`, `update`, `remove`, `settle` and
 *  `setRemind` reject on failure; `toggle` puts the dot back and says so itself. */
export function useHabits() {
  const { session } = useAuth();
  const { flash } = useUI();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<HabitWeek | null>(null);
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  /** Requests about dots go one after another: two quick taps must not swap places. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);
  const shownWeek = useRef<string | undefined>(undefined);

  /** `week` is any day of the wanted week; the current one when absent. */
  const load = useCallback(
    async (week?: string) => {
      if (!userId) return;
      const request = ++latest.current;
      shownWeek.current = week;
      setError(false);
      await queue.current;
      try {
        const next = await api.get<HabitWeek>(`/habits${week ? `?week=${week}` : ''}`, { noCache: true });
        if (request !== latest.current) return;
        setData(next);
        setMarks(new Set(next.marks.map((m) => markKey(m.habitId, m.day))));
      } catch {
        if (request === latest.current) setError(true);
      }
    },
    [userId]
  );

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const reload = useCallback(() => load(shownWeek.current), [load]);

  const toggle = useCallback(
    (habitId: string, day: string, on: boolean) => {
      const key = markKey(habitId, day);
      const put = (present: boolean) =>
        setMarks((prev) => {
          const next = new Set(prev);
          if (present) next.add(key);
          else next.delete(key);
          return next;
        });
      put(on);
      const path = `/habits/${habitId}/marks/${day}`;
      queue.current = queue.current
        .then(() => (on ? api.put<void>(path, undefined, { keepalive: true }) : api.del<void>(path, { keepalive: true })))
        .catch(() => {
          put(!on);
          flash('Не удалось сохранить отметку');
        });
    },
    [flash]
  );

  // Sent without waiting for anything, since the page may be closing. The order does not
  // matter to the dots still on their way: this only moves the date.
  const token = session?.access_token;
  const settle = useCallback(async () => {
    await api.post('/habits/settle', undefined, { keepalive: true, token });
    setData((prev) => prev && { ...prev, settledThrough: addDays(prev.today, -1) });
  }, [token]);

  const create = useCallback(
    async (habits: HabitDraft[]) => {
      await api.post('/habits', { habits });
      trackFeature('habits_add');
      await reload();
    },
    [reload]
  );

  const update = useCallback(
    async (id: string, habit: HabitDraft) => {
      await queue.current;
      await api.put(`/habits/${id}`, habit);
      trackFeature('habits_edit');
      await reload();
    },
    [reload]
  );

  const remove = useCallback(
    async (id: string) => {
      await queue.current;
      await api.del(`/habits/${id}`);
      trackFeature('habits_remove');
      await reload();
    },
    [reload]
  );

  const setRemind = useCallback(async (remind: Remind) => {
    await api.patch('/habits/settings', { remind });
    trackFeature('habits_reminder', remind);
    setData((prev) => prev && { ...prev, remind });
  }, []);

  return useMemo(
    () => ({ data, marks, error, load, reload, toggle, settle, create, update, remove, setRemind }),
    [data, marks, error, load, reload, toggle, settle, create, update, remove, setRemind]
  );
}
