import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { addDays, markKey, todayInBishkek, type HabitData, type Remind, type TrackerState } from '../lib/habits';
import { trackFeature } from '../lib/tracking';

export type HabitDraft = { title: string; weekdays: number[]; color: number };

function withItem(set: Set<string>, item: string, present: boolean) {
  const next = new Set(set);
  if (present) next.add(item);
  else next.delete(item);
  return next;
}

/** The habit tracker with its whole history. `create`, `update`, `remove`, `settle` and
 *  `setRemind` reject on failure; `toggle` and `setSkip` undo themselves
 *  and say so. */
export function useHabits() {
  const { session } = useAuth();
  const { flash } = useUI();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<HabitData | null>(null);
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [skips, setSkips] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  /** Requests about dots go one after another: two quick taps must not swap places. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!userId) return;
    const request = ++latest.current;
    setError(false);
    await queue.current;
    try {
      const next = await api.get<HabitData>('/habits', { noCache: true });
      if (request !== latest.current) return;
      setData(next);
      setMarks(new Set(next.marks.map((m) => markKey(m.habitId, m.day))));
      setSkips(new Set(next.skips));
    } catch {
      if (request === latest.current) setError(true);
    }
  }, [userId]);

  useEffect(() => {
    setData(null);
    reload();
  }, [reload]);

  // A tab left open overnight: come back to it on the new day.
  const today = data?.today;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && today && today !== todayInBishkek()) reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [today, reload]);

  /** Shows the change at once and takes it back if the server refuses. */
  const send = useCallback(
    (path: string, on: boolean, show: (present: boolean) => void) => {
      show(on);
      queue.current = queue.current
        .then(() => (on ? api.put<void>(path, undefined, { keepalive: true }) : api.del<void>(path, { keepalive: true })))
        .catch(() => {
          show(!on);
          flash('Не удалось сохранить отметку');
        });
    },
    [flash]
  );

  const toggle = useCallback(
    (habitId: string, day: string, on: boolean) => {
      const key = markKey(habitId, day);
      send(`/habits/${habitId}/marks/${day}`, on, (present) => setMarks((prev) => withItem(prev, key, present)));
    },
    [send]
  );

  const setSkip = useCallback(
    (day: string, on: boolean) => send(`/habits/skips/${day}`, on, (present) => setSkips((prev) => withItem(prev, day, present))),
    [send]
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

  const at = useMemo<TrackerState | null>(
    () => data && { today: data.today, settledThrough: data.settledThrough, marks, skips },
    [data, marks, skips]
  );

  return { data, at, error, reload, toggle, setSkip, settle, create, update, remove, setRemind };
}
