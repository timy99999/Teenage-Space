import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EventItem } from '../types';
import { api } from '../lib/api';
import { trackFeature } from '../lib/tracking';
import { useAuth } from './AuthContext';
import { useUI } from './UIContext';

interface CalendarContextValue {
  /** Events in the user's personal calendar, including ones gone from the catalogue. */
  events: EventItem[];
  loading: boolean;
  error: boolean;
  has: (id: string) => boolean;
  toggle: (event: EventItem) => Promise<void>;
  reload: () => Promise<void>;
}

const CalendarContext = createContext<CalendarContextValue | null>(null);

/** One shared list, so a card, the event's modal and the cabinet always agree. */
export function CalendarProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { flash } = useUI();
  const userId = session?.user.id ?? null;
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Whose list is wanted now: an answer for a previous account is dropped.
  const currentUser = useRef<string | null>(null);
  const pending = useRef(new Set<string>());

  const reload = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(false);
    try {
      const list = await api.get<EventItem[]>('/calendar');
      if (currentUser.current === userId) setEvents(list);
    } catch {
      if (currentUser.current === userId) setError(true);
    } finally {
      if (currentUser.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    currentUser.current = userId;
    setEvents([]);
    setError(false);
    setLoading(false);
    reload();
  }, [userId, reload]);

  const ids = useMemo(() => new Set(events.map((e) => e.id)), [events]);
  const has = useCallback((id: string) => ids.has(id), [ids]);

  const toggle = useCallback(
    async (event: EventItem) => {
      if (!userId) {
        flash('Войдите или создайте аккаунт, чтобы добавлять мероприятия в календарь');
        return;
      }
      if (pending.current.has(event.id)) return;
      pending.current.add(event.id);
      const wasOn = ids.has(event.id);
      const put = (on: boolean) =>
        setEvents((prev) => {
          const rest = prev.filter((e) => e.id !== event.id);
          return on ? [...rest, event] : rest;
        });
      put(!wasOn);
      try {
        if (wasOn) await api.del(`/calendar/${event.id}`);
        else await api.put(`/calendar/${event.id}`);
        trackFeature(wasOn ? 'calendar_remove' : 'calendar_add');
        flash(wasOn ? 'Убрано из календаря' : 'Добавлено в календарь');
      } catch (e) {
        if (currentUser.current === userId) put(wasOn);
        flash(e instanceof Error ? e.message : 'Не удалось изменить календарь');
      } finally {
        pending.current.delete(event.id);
      }
    },
    [userId, ids, flash]
  );

  const value = useMemo(
    () => ({ events, loading, error, has, toggle, reload }),
    [events, loading, error, has, toggle, reload]
  );
  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
}

export function useCalendar() {
  const ctx = useContext(CalendarContext);
  if (!ctx) throw new Error('useCalendar must be used within CalendarProvider');
  return ctx;
}
