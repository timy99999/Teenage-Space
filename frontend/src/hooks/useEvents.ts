import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getCached, getOrFetch } from '../lib/dataCache';
import type { EventItem, InternshipPay, InternshipPlace, VolunteerKind } from '../types';

const TTL_MS = 60000;

export interface EventFilters {
  scope: 'upcoming' | 'past' | 'all';
  category?: string;
  excludeCategory?: string;
  categories?: string[];
  themes?: string[];
  modes?: string[];
  price?: 'free' | 'paid' | null;
  level?: 'local' | 'intl' | null;
  internshipPlace?: InternshipPlace | null;
  internshipPay?: InternshipPay | null;
  volunteerKind?: VolunteerKind | null;
  age?: string;
  /** Free-text search — catalog only. */
  q?: string;
  sort?: 'new' | 'deadline';
  /** Only what suits the signed-in user (GET /recommendations). `for` identifies the
   *  profile state the list depends on, so changing interests refetches it. */
  recommended?: { for: string } | null;
}

function buildQuery(filters: EventFilters): string {
  const params = new URLSearchParams();
  params.set('scope', filters.scope);
  if (filters.category) params.set('category', filters.category);
  if (filters.excludeCategory) params.set('excludeCategory', filters.excludeCategory);
  if (filters.categories?.length) params.set('categories', filters.categories.join(','));
  if (filters.themes?.length) params.set('themes', filters.themes.join(','));
  if (filters.modes?.length) params.set('modes', filters.modes.join(','));
  if (filters.price) params.set('price', filters.price);
  if (filters.level) params.set('level', filters.level);
  if (filters.internshipPlace) params.set('internshipPlace', filters.internshipPlace);
  if (filters.internshipPay) params.set('internshipPay', filters.internshipPay);
  if (filters.volunteerKind) params.set('volunteerKind', filters.volunteerKind);
  if (filters.age) params.set('age', filters.age);
  // Mirror the backend's @MaxLength(100) so an over-long term can't 400 the request.
  const q = filters.q?.trim().slice(0, 100);
  if (q) params.set('q', q);
  if (filters.sort && filters.sort !== 'new') params.set('sort', filters.sort);
  return params.toString();
}

export function useEvents(filters: EventFilters) {
  const key = buildQuery(filters);
  // Search results are volatile and query-specific — keep them out of the persistent
  // (localStorage) cache so it doesn't fill up with one-off queries. Plain catalog
  // views still get the stale-while-error persistence.
  // A personal list stays out of it too: it must not outlive the account on a shared device.
  const recommendedFor = filters.recommended?.for ?? null;
  const uncached = !!filters.q?.trim() || recommendedFor !== null;
  const [events, setEvents] = useState<EventItem[]>(() =>
    uncached ? [] : getCached<EventItem[]>(`events?${key}`) ?? []
  );
  const [loading, setLoading] = useState(() => uncached || !getCached<EventItem[]>(`events?${key}`));
  // True only once the retries below are exhausted with no cached fallback to show
  // instead — i.e. the grid really is empty because loading failed, not because
  // there's nothing to show. Lets the UI say so instead of pretending "ничего нет".
  const [error, setError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `events?${key}`;
    const cached = uncached ? null : getCached<EventItem[]>(cacheKey);
    setError(false);
    if (cached) {
      setEvents(cached);
      setLoading(false);
    } else {
      setLoading(true);
      // In search mode, drop the previous query's results immediately so the grid
      // never flashes a stale/unfiltered list while the new request is in flight.
      if (uncached) setEvents([]);
    }
    const fetcher = () => api.get<EventItem[]>(`${recommendedFor !== null ? '/recommendations' : '/events'}?${key}`);
    // A first-time guest has no cached copy to fall back to (getOrFetch's
    // stale-while-error only helps once something has been fetched before), so a
    // single transient blip — a cold Railway container, a dropped request — would
    // otherwise render as "ничего нет" with no error and no way to recover short of
    // a manual reload. A couple of quick retries covers that without masking a real
    // outage (which still ends up empty after these run out).
    function withRetries(retriesLeft: number): Promise<EventItem[]> {
      const attempt = uncached ? fetcher() : getOrFetch<EventItem[]>(cacheKey, fetcher, TTL_MS);
      if (retriesLeft <= 0) return attempt;
      return attempt.catch(
        () => new Promise<EventItem[]>((resolve, reject) => {
          setTimeout(() => withRetries(retriesLeft - 1).then(resolve, reject), 1500);
        })
      );
    }
    const request = withRetries(2);
    request
      .then((data) => {
        // A superseded request (key changed) has cancelled === true — its result is dropped,
        // so responses can't land out of order.
        if (!cancelled) {
          setEvents(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled && !cached) {
          setEvents([]);
          setLoading(false);
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, uncached, recommendedFor, retryTick]);

  return { events, loading, error, retry: () => setRetryTick((n) => n + 1) };
}

export function useEvent(id: string | null) {
  const cacheKey = id ? `event/${id}` : null;
  const [event, setEvent] = useState<EventItem | null>(() => (cacheKey ? getCached<EventItem>(cacheKey) : null));

  useEffect(() => {
    if (!id || !cacheKey) {
      setEvent(null);
      return;
    }
    let cancelled = false;
    const cached = getCached<EventItem>(cacheKey);
    if (cached) setEvent(cached);
    getOrFetch<EventItem>(cacheKey, () => api.get<EventItem>(`/events/${id}`), TTL_MS)
      .then((data) => {
        if (!cancelled) setEvent(data);
      })
      .catch(() => {
        if (!cancelled && !cached) setEvent(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return event;
}
