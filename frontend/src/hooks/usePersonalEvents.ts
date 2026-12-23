import { useCallback, useEffect, useState } from 'react';
import type { PersonalEvent } from '../types';
import { api } from '../lib/api';
import { trackFeature } from '../lib/tracking';
import { useAuth } from '../contexts/AuthContext';

/** The user's own calendar entries. `save` and `remove` reject on failure. */
export function usePersonalEvents() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [own, setOwn] = useState<PersonalEvent[]>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!userId) return;
    setError(false);
    try {
      setOwn(await api.get<PersonalEvent[]>('/personal-events'));
    } catch {
      setError(true);
    }
  }, [userId]);

  useEffect(() => {
    setOwn([]);
    reload();
  }, [reload]);

  const save = useCallback(async ({ id, ...body }: Omit<PersonalEvent, 'id'> & { id?: string }) => {
    const saved = id
      ? await api.put<PersonalEvent>(`/personal-events/${id}`, body)
      : await api.post<PersonalEvent>('/personal-events', body);
    trackFeature(id ? 'calendar_own_edit' : 'calendar_own_add');
    setOwn((prev) => [...prev.filter((e) => e.id !== saved.id), saved]);
  }, []);

  const remove = useCallback(async (id: string) => {
    await api.del(`/personal-events/${id}`);
    trackFeature('calendar_own_remove');
    setOwn((prev) => prev.filter((e) => e.id !== id));
  }, []);

  return { own, error, reload, save, remove };
}
