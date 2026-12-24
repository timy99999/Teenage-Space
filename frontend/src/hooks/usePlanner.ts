import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import {
  dayKey,
  repeats,
  type DayStatus,
  type PlannerData,
  type PlannerSettings,
  type Task,
  type TaskDraft
} from '../lib/planner';
import { todayInBishkek } from '../lib/habits';
import { trackFeature } from '../lib/tracking';

const NO_TASKS: Task[] = [];

/** Tasks of the planner. `save`, `remove` and `saveSettings` reject on failure; the quick
 *  ones (`setDone`, `skip`, `move`) show the change at once, undo it on failure and say so. */
export function usePlanner() {
  const { session } = useAuth();
  const { flash } = useUI();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<PlannerData | null>(null);
  const [marks, setMarks] = useState<Map<string, DayStatus>>(new Map());
  const [error, setError] = useState(false);
  /** Requests go one after another: two quick taps must not swap places. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  /** Earliest day asked for; undefined = what the server gives by default. */
  const from = useRef<string | undefined>(undefined);

  const reload = useCallback(async () => {
    if (!userId) return;
    const request = ++latest.current;
    setError(false);
    await queue.current;
    try {
      const next = await api.get<PlannerData>(`/planner${from.current ? `?from=${from.current}` : ''}`, { noCache: true });
      if (request !== latest.current) return;
      setData(next);
      setMarks(new Map(next.days.map((d) => [dayKey(d.taskId, d.day), d.status])));
    } catch {
      if (request === latest.current) setError(true);
    }
  }, [userId]);

  useEffect(() => {
    setData(null);
    from.current = undefined;
    reload();
  }, [reload]);

  // Meanwhile a task may have been marked in Telegram, or a new day begun.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  /** Loads what was finished earlier, for weeks and months gone by. */
  const loaded = data?.from;
  const ensure = useCallback(
    (day: string) => {
      if (!loaded || day >= (from.current ?? loaded)) return;
      from.current = day;
      reload();
    },
    [loaded, reload]
  );

  const patch = useCallback((ids: string[], change: Partial<Task>) => {
    setData((prev) => prev && { ...prev, tasks: prev.tasks.map((t) => (ids.includes(t.id) ? { ...t, ...change } : t)) });
  }, []);

  /** On failure the server's version is taken instead of guessing the previous one. */
  const send = useCallback(
    (request: () => Promise<unknown>, failure: string) => {
      latest.current += 1; // an answer already on its way would show the old state
      queue.current = queue.current.then(request).catch(() => {
        flash(failure);
        reload();
      });
    },
    [flash, reload]
  );

  const mark = useCallback((task: Task, day: string, status: DayStatus | null) => {
    setMarks((prev) => {
      const next = new Map(prev);
      if (status) next.set(dayKey(task.id, day), status);
      else next.delete(dayKey(task.id, day));
      return next;
    });
  }, []);

  /** `day` matters to repeating tasks only. */
  const setDone = useCallback(
    (task: Task, day: string, done: boolean) => {
      if (repeats(task)) mark(task, day, done ? 'done' : null);
      else patch([task.id], done ? { doneAt: new Date().toISOString(), doneDay: todayInBishkek() } : { doneAt: null, doneDay: null });
      if (done) trackFeature('planner_done');
      const path = `/planner/tasks/${task.id}/done/${day}`;
      send(
        () => (done ? api.put<void>(path, undefined, { keepalive: true }) : api.del<void>(path, { keepalive: true })),
        'Не удалось сохранить отметку'
      );
    },
    [mark, patch, send]
  );

  const skip = useCallback(
    (task: Task, day: string) => {
      mark(task, day, 'skipped');
      send(() => api.put<void>(`/planner/tasks/${task.id}/skip/${day}`), 'Не удалось пропустить день');
    },
    [mark, send]
  );

  const move = useCallback(
    (ids: string[], day: string) => {
      patch(ids, { day });
      trackFeature('planner_move');
      send(async () => {
        // The server takes a hundred at a time.
        for (let i = 0; i < ids.length; i += 100) await api.post('/planner/tasks/move', { ids: ids.slice(i, i + 100), day });
      }, 'Не удалось перенести');
    },
    [patch, send]
  );

  const save = useCallback(async (draft: TaskDraft, id?: string) => {
    await queue.current;
    const saved = id ? await api.put<Task>(`/planner/tasks/${id}`, draft) : await api.post<Task>('/planner/tasks', draft);
    trackFeature(id ? 'planner_edit' : 'planner_add');
    latest.current += 1;
    setData(
      (prev) =>
        prev && { ...prev, tasks: id ? prev.tasks.map((t) => (t.id === id ? saved : t)) : [...prev.tasks, saved] }
    );
  }, []);

  const remove = useCallback(async (id: string) => {
    await queue.current;
    await api.del(`/planner/tasks/${id}`);
    trackFeature('planner_remove');
    latest.current += 1;
    setData((prev) => prev && { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) });
  }, []);

  const saveSettings = useCallback(async (settings: PlannerSettings) => {
    await api.patch('/planner/settings', settings);
    const channels = [settings.remindBot && 'bot', settings.remindPush && 'push'].filter(Boolean).join('+');
    trackFeature('planner_reminder', channels || 'off');
    setData((prev) => prev && { ...prev, settings });
  }, []);

  const tasks = data?.tasks ?? NO_TASKS;
  return useMemo(
    () => ({ data, tasks, marks, error, reload, ensure, setDone, skip, move, save, remove, saveSettings }),
    [data, tasks, marks, error, reload, ensure, setDone, skip, move, save, remove, saveSettings]
  );
}

export type Planner = ReturnType<typeof usePlanner>;
