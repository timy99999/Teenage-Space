import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useEvents } from '../hooks/useEvents';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useNews } from '../hooks/useNews';
import { useFavorites } from '../hooks/useFavorites';
import { useRatings } from '../hooks/useRatings';
import { useCardViewCounts, cardViewKey } from '../hooks/useTraffic';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { CATEGORY_SEO, categoryJsonLd } from '../data/categorySeo';
import { CATS, EVENT_MODES, INTERNSHIP_PAYS, INTERNSHIP_PLACES, NAV_CATS, THEME_FILTERS, TITLES, VOLUNTEER_KINDS, plural, themesForFilters } from '../data/constants';
import { EventCalendar } from '../components/EventCalendar';
import { EventCard } from '../components/EventCard';
import { MobileInstall } from '../components/InstallApp';
import { MobileSignup } from '../components/MobileSignup';
import { NewsCard } from '../components/NewsCard';
import { Chip } from '../components/Chip';
import { CardSizeSlider } from '../components/CardSizeSlider';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CheckEventDialog } from '../components/CheckEventDialog';
import { EditEventModal } from '../components/EditEventModal';
import { carryCatalogSearch } from '../lib/catalogNav';
import { trackFeature } from '../lib/tracking';
import { Seo } from '../components/Seo';
import { Loader } from '../components/Loader';
import type { EventItem } from '../types';

type ConfirmKind = 'archive' | 'voting' | 'delete';

const CONFIRM_COPY: Record<ConfirmKind, { title: string; message: (title: string) => string; confirmLabel: string; endpoint: (id: string) => string; method: 'del' | 'post'; success: string }> = {
  archive: {
    title: 'Перенести в архив?',
    message: (title) => `«${title}» будет скрыт с сайта и перенесён в архив.`,
    confirmLabel: 'В архив',
    endpoint: (id) => `/admin/events/${id}/archive`,
    method: 'post',
    success: 'Перенесено в архив'
  },
  voting: {
    title: 'Перенести в голосование?',
    message: (title) => `«${title}» пропадёт из «Возможности» и появится в «Голосование».`,
    confirmLabel: 'В голосование',
    endpoint: (id) => `/admin/events/${id}/move-to-voting`,
    method: 'post',
    success: 'Перенесено в голосование'
  },
  delete: {
    title: 'Удалить пост?',
    message: (title) => `«${title}» будет удалён без возможности восстановления.`,
    confirmLabel: 'Удалить',
    endpoint: (id) => `/admin/events/${id}`,
    method: 'del',
    success: 'Пост удалён'
  }
};

export type GridMode = 'opps' | 'fav' | 'vote' | 'news';

const THEME_KEYS = THEME_FILTERS.map((t) => t.key);
const MODE_KEYS: string[] = EVENT_MODES.map((m) => m.key);
const CAT_KEYS = NAV_CATS.map((c) => c.key);
// Filter params that live in the URL (and, for the catalog, in localStorage).
const URL_FILTER_KEYS = ['themes', 'cats', 'modes', 'price', 'level', 'age', 'q', 'sort', 'rec', 'place', 'pay', 'kind'] as const;
// Subset persisted to localStorage — search text and sort are intentionally NOT
// remembered across fresh visits, only the actual filters.
const REMEMBERED_KEYS = ['themes', 'cats', 'modes', 'price', 'level', 'age'] as const;
const FILTERS_LS_KEY = 'ts-opps-filters-v1';

/** Переопределение SEO-тегов для случая, когда каталог смонтирован не на своём
 *  адресе: мобильная главная рендерит <GridPage mode="opps" /> прямо на "/". */
export interface GridSeoOverride {
  title?: string;
  description?: string;
  /** Канонический путь — без него на "/" уехал бы canonical на /opportunities. */
  path?: string;
  jsonLd?: object | object[];
}

/** Two choices next to «Рекомендованные»; pressing the chosen one again clears it. */
function SwitchFilter<K extends string>({ label, options, value, onChange }: {
  label: string;
  options: { key: K; label: string }[];
  value: K | null;
  onChange: (value: K | null) => void;
}) {
  return (
    <div className="ts-sort-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          className={`ts-sort-seg-btn${value === o.key ? ' active' : ''}`}
          aria-pressed={value === o.key}
          onClick={() => onChange(value === o.key ? null : o.key)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function GridPage({ mode, seo }: { mode: GridMode; seo?: GridSeoOverride }) {
  const navigate = useNavigate();
  const { category } = useParams();
  const [params, setParams] = useSearchParams();

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [editedEvents, setEditedEvents] = useState<Record<string, EventItem>>({});
  const [confirmTarget, setConfirmTarget] = useState<{ event: EventItem; kind: ConfirmKind } | null>(null);
  const [editTarget, setEditTarget] = useState<EventItem | null>(null);
  const [checkTarget, setCheckTarget] = useState<EventItem | null>(null);
  const { session, profile, loading: authLoading, isSuperAdmin, hasPerm } = useAuth();
  const canEditCards = hasPerm('card_edit');
  const { flash } = useUI();
  const cardViewCounts = useCardViewCounts();

  const isOpps = mode === 'opps';
  const isFav = mode === 'fav';
  const isVote = mode === 'vote';
  const isNews = mode === 'news';

  const scope = isVote ? 'past' : isFav ? 'all' : 'upcoming';

  // ---- filter state, derived straight from the URL (single source of truth) ----
  const readList = (key: string, allowed: string[]) =>
    (params.get(key)?.split(',') ?? []).map((s) => s.trim()).filter((v) => allowed.includes(v));

  const fThemes = readList('themes', THEME_KEYS);
  const fCats = readList('cats', CAT_KEYS);
  const fModes = readList('modes', MODE_KEYS);
  const priceParam = params.get('price');
  const fPrice: 'free' | 'paid' | null = priceParam === 'free' || priceParam === 'paid' ? priceParam : null;
  const levelParam = params.get('level');
  const fLevel: 'local' | 'intl' | null = levelParam === 'local' || levelParam === 'intl' ? levelParam : null;
  // Filters that exist in one category only.
  const isInternships = isOpps && category === 'internship';
  const fPlace = isInternships ? INTERNSHIP_PLACES.find((p) => p.key === params.get('place'))?.key ?? null : null;
  const fPay = isInternships ? INTERNSHIP_PAYS.find((p) => p.key === params.get('pay'))?.key ?? null : null;
  const isVolunteering = isOpps && category === 'volunteering';
  const fKind = isVolunteering ? VOLUNTEER_KINDS.find((k) => k.key === params.get('kind'))?.key ?? null : null;
  const ageRaw = (params.get('age') ?? '').trim();
  // Validate like the other filters — a stale link with ?age=<junk> should be
  // ignored silently, not shown as an active-but-ineffective filter.
  const ageApplied = /^\d{1,3}(-\d{1,3})?$/.test(ageRaw) ? ageRaw : '';
  const sort: 'new' | 'deadline' = params.get('sort') === 'deadline' ? 'deadline' : 'new';
  // «Рекомендованные»: a personal narrowing on top of every other filter.
  const recommended = isOpps && params.get('rec') === '1';
  // Calendar instead of cards. In the URL so it survives reloads and category changes;
  // not a filter, so "Сбросить всё" leaves it alone.
  const calendarView = isOpps && params.get('view') === 'calendar';
  // Why there is nothing to recommend yet, if so — each needs its own way out.
  const recBlocked: 'login' | 'interests' | null =
    !recommended || authLoading
      ? null
      : !session
        ? 'login'
        : profile && !profile.interests.length
          ? 'interests'
          : null;
  const recReady = recommended && !!profile?.interests.length;
  const qApplied = isOpps ? (params.get('q') ?? '').trim() : '';

  // Local, uncommitted input state (mirrors the URL, resynced on back/forward).
  const [ageInput, setAgeInput] = useState(ageApplied);
  const [searchInput, setSearchInput] = useState(qApplied);
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  useEffect(() => {
    if (ageApplied !== ageInput.trim()) setAgeInput(ageApplied);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ageApplied]);

  useEffect(() => {
    if (qApplied !== searchInput.trim()) setSearchInput(qApplied);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qApplied]);

  const patchParams = (mut: (p: URLSearchParams) => void, replace = true) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        mut(next);
        return next;
      },
      { replace }
    );
  };

  const setSingle = (key: string, value: string | null) =>
    patchParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
    });

  const toggleInList = (key: string, allowed: string[], value: string) =>
    patchParams((p) => {
      const cur = (p.get(key)?.split(',') ?? []).filter((v) => allowed.includes(v));
      const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
      if (next.length) p.set(key, next.join(','));
      else p.delete(key);
    });

  const toggleTheme = (k: string) => {
    trackFeature('filter_apply', 'theme');
    toggleInList('themes', THEME_KEYS, k);
  };
  const toggleCat = (k: string) => {
    trackFeature('filter_apply', 'category');
    toggleInList('cats', CAT_KEYS, k);
  };
  const toggleMode = (k: string) => {
    trackFeature('filter_apply', 'mode');
    toggleInList('modes', MODE_KEYS, k);
  };
  const togglePrice = (k: 'free' | 'paid') => {
    trackFeature('filter_apply', 'price');
    setSingle('price', fPrice === k ? null : k);
  };
  const setCategoryFilter = (key: 'place' | 'pay' | 'kind', detail: string, value: string | null) => {
    trackFeature('filter_apply', detail);
    setSingle(key, value);
  };
  const toggleLevel = (k: 'local' | 'intl') => {
    trackFeature('filter_apply', 'level');
    setSingle('level', fLevel === k ? null : k);
  };
  const applyAge = () => {
    trackFeature('filter_apply', 'age');
    setSingle('age', ageInput.trim() || null);
  };

  // Push the debounced search term into the URL (catalog only).
  useEffect(() => {
    if (!isOpps) return;
    const next = debouncedSearch.trim();
    if ((params.get('q') ?? '').trim() === next) return;
    patchParams((p) => {
      if (next) p.set('q', next);
      else p.delete('q');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, isOpps]);

  // localStorage: restore filters on a fresh visit that has no filter params,
  // and keep the store in sync afterwards. URL params always win.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (!isOpps) return;
    if (URL_FILTER_KEYS.some((k) => params.has(k))) return;
    let saved: Record<string, unknown> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(FILTERS_LS_KEY) || 'null');
    } catch {
      saved = null;
    }
    if (!saved || typeof saved !== 'object') return;
    patchParams((p) => {
      for (const k of REMEMBERED_KEYS) {
        const v = saved![k];
        if (typeof v === 'string' && v) p.set(k, v);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Canonical serialisation of the filters after validation.
  const normalizedFilters: Record<string, string | null> = {
    themes: fThemes.length ? fThemes.join(',') : null,
    cats: fCats.length ? fCats.join(',') : null,
    modes: fModes.length ? fModes.join(',') : null,
    price: fPrice,
    level: fLevel,
    age: ageApplied || null,
    sort: sort === 'deadline' ? 'deadline' : null,
    place: fPlace,
    pay: fPay,
    kind: fKind
  };

  // Rewrite the URL with validated values so junk from a stale link
  // (?themes=foo,it, ?sort=xxx, ?age=abc) doesn't linger in the address bar or
  // get mirrored verbatim into localStorage.
  useEffect(() => {
    if (!(isOpps || isVote)) return;
    const needsFix = Object.entries(normalizedFilters).some(
      ([k, v]) => (v ?? null) !== (params.get(k) ?? null)
    );
    if (!needsFix) return;
    patchParams((p) => {
      for (const [k, v] of Object.entries(normalizedFilters)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, isOpps, isVote]);

  useEffect(() => {
    if (!isOpps) return;
    const obj: Record<string, string> = {};
    for (const k of REMEMBERED_KEYS) {
      const v = normalizedFilters[k];
      if (v) obj[k] = v;
    }
    try {
      if (Object.keys(obj).length) localStorage.setItem(FILTERS_LS_KEY, JSON.stringify(obj));
      else localStorage.removeItem(FILTERS_LS_KEY);
    } catch {
      /* localStorage unavailable — non-fatal */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, isOpps]);

  // Стажировки живут только под своей вкладкой (/opportunities/internship): ни в «Все»
  // (сетка, календарь, поиск), ни в других категориях, даже если отмечены и ими.
  const { events: fetchedEvents, loading: eventsLoading, error: loadError, retry: retryEvents } = useEvents({
    scope,
    category: isOpps ? category : undefined,
    excludeCategory: isOpps && !isInternships ? 'internship' : undefined,
    categories: isVote ? fCats : undefined,
    themes: themesForFilters(fThemes),
    modes: fModes,
    price: fPrice,
    level: fLevel,
    internshipPlace: fPlace,
    internshipPay: fPay,
    volunteerKind: fKind,
    age: ageApplied,
    q: isOpps ? qApplied : undefined,
    sort: isOpps ? sort : undefined,
    recommended: recReady ? { for: `${profile!.id}:${profile!.birthDate}:${profile!.interests.join()}` } : null
  });
  // Until the profile is in, the hook is still holding the general catalogue — never
  // present that as a recommendation.
  // The hook also keeps the previous tab's list while the next one loads, hence the internship check here.
  const events = (recommended && !recReady ? [] : fetchedEvents)
    .filter((e) => !removedIds.has(e.id))
    .map((e) => editedEvents[e.id] ?? e)
    .filter((e) => !isOpps || isInternships || !e.categories.includes('internship'));
  const loading = recommended && !recReady ? !recBlocked : eventsLoading;
  const { news } = useNews();
  const { favorites, toggle } = useFavorites();
  const { ratings, rate } = useRatings();

  // Preserve the current filter query when opening a card (push, so Back closes the modal).
  const openEvent = (id: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('event', id);
      return next;
    });

  async function runConfirmedAction() {
    if (!confirmTarget) return;
    const { event, kind } = confirmTarget;
    const copy = CONFIRM_COPY[kind];
    setConfirmTarget(null);
    try {
      if (copy.method === 'del') await api.del(copy.endpoint(event.id));
      else await api.post(copy.endpoint(event.id));
      setRemovedIds((prev) => new Set(prev).add(event.id));
      flash(copy.success);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось выполнить действие');
    }
  }

  let count = 0;
  if (isNews) {
    count = news.length;
  } else if (isFav) {
    count = events.filter((e) => favorites.has(e.id)).length;
  } else {
    count = events.length;
  }

  const favEvents = isFav ? events.filter((e) => favorites.has(e.id)) : events;
  // While a request is in flight, don't flash the "nothing here" state.
  const isEmpty = isNews ? news.length === 0 : !loading && favEvents.length === 0;
  // Nothing to show yet on the very first load (as opposed to revalidating an
  // already-populated grid, which just dims it below) — fill that gap with the
  // site's own loading animation instead of a blank strip.
  const showInitialLoader = !isNews && loading && favEvents.length === 0;

  // Record a search once it has settled AND its results have landed, so an empty
  // outcome can be told apart from one still in flight. The zero-result case is
  // the interesting one: the UI has always rendered it, but nothing recorded
  // which queries come back with nothing.
  const trackedQuery = useRef<string | null>(null);
  useEffect(() => {
    // An empty result inside «Рекомендованные» says nothing about the catalogue.
    if (!isOpps || loading || recommended) return;
    const q = qApplied.slice(0, 120);
    if (q.length < 3 || trackedQuery.current === q) return;
    trackedQuery.current = q;
    trackFeature(count === 0 ? 'search_zero_result' : 'search_query', q);
  }, [isOpps, loading, recommended, qApplied, count]);

  const subLabel = isOpps && category ? CATS.find((c) => c.key === category)?.label ?? '' : '';
  const pageTitle = isOpps ? TITLES.opps : TITLES[mode];
  const catSeo = isOpps && category ? CATEGORY_SEO[category] : undefined;

  const activeFilterCount =
    fThemes.length + fCats.length + fModes.length + (fPrice ? 1 : 0) + (fLevel ? 1 : 0) + (ageApplied ? 1 : 0) + (fPlace ? 1 : 0) + (fPay ? 1 : 0) + (fKind ? 1 : 0) + (qApplied ? 1 : 0);
  const nonSearchFilterCount = activeFilterCount - (qApplied ? 1 : 0);
  const anyActive = activeFilterCount > 0 || sort !== 'new' || recommended;

  const resetAll = () => {
    trackFeature('filter_reset', 'all');
    setAgeInput('');
    setSearchInput('');
    patchParams((p) => URL_FILTER_KEYS.forEach((k) => p.delete(k)));
  };
  const clearSearchOnly = () => {
    trackFeature('filter_reset', 'search');
    setSearchInput('');
    setSingle('q', null);
  };
  const resetFiltersKeepSearch = () => {
    trackFeature('filter_reset', 'filters');
    setAgeInput('');
    patchParams((p) => [...REMEMBERED_KEYS, 'place', 'pay', 'kind'].forEach((k) => p.delete(k)));
  };

  const gridPath = isOpps ? (category ? `/opportunities/${category}` : '/opportunities') : isFav ? '/favorites' : isVote ? '/vote' : '/news';

  return (
    <div className={`ts-grid-page${isOpps || isVote ? ' ts-grid-page-compact' : ''}`}>
      <Seo
        title={seo?.title ?? catSeo?.title ?? (subLabel ? `${pageTitle} — ${subLabel}` : pageTitle)}
        description={seo?.description ?? catSeo?.description}
        path={seo?.path ?? gridPath}
        jsonLd={seo?.jsonLd ?? (catSeo && category ? categoryJsonLd(category, subLabel, catSeo) : undefined)}
        noindex={isFav || isVote}
      />
      <header className="ts-grid-header">
        <div className="ts-grid-title-wrap">
          <h1 className="ts-grid-title">{pageTitle}</h1>
          {subLabel && <div className="ts-grid-subtitle">{subLabel}</div>}
          <div className="ts-grid-count">
            {isNews ? plural(count, 'новость', 'новости', 'новостей') : plural(count, 'мероприятие', 'мероприятия', 'мероприятий')}
          </div>
        </div>
        <div style={{ flex: 1 }} />
        {(isOpps || isVote) && (
          <div className="ts-filters">
            <div className="ts-filter-group">
              <div className="ts-filter-label">Тема</div>
              <div className="ts-filter-chips grid-2">
                {THEME_FILTERS.map((t) => (
                  <Chip key={t.key} label={t.label} small onGrey active={fThemes.includes(t.key)} onClick={() => toggleTheme(t.key)} />
                ))}
              </div>
            </div>
            <div className="ts-filter-group">
              <div className="ts-filter-label">Возраст</div>
              <div className="ts-age-row">
                <input
                  className="ts-age-input"
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value.replace(/[^0-9-]/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyAge();
                  }}
                  placeholder="15 или 12-15"
                />
                <button className="ts-age-apply" onClick={applyAge}>
                  ✓
                </button>
              </div>
              <div className="ts-age-hint">{ageApplied ? `фильтр: ${ageApplied}` : 'например 15 или 12-15'}</div>
            </div>
            <div className="ts-filter-group">
              <div className="ts-filter-label">Формат</div>
              <div className="ts-filter-chips grid-2">
                {EVENT_MODES.map((m) => (
                  <Chip key={m.key} label={m.label} small onGrey active={fModes.includes(m.key)} onClick={() => toggleMode(m.key)} />
                ))}
              </div>
            </div>
            <div className="ts-filter-group stacked">
              <div className="ts-filter-label">Цена</div>
              <div className="ts-filter-chips col">
                {[
                  { k: 'paid' as const, l: 'Платно' },
                  { k: 'free' as const, l: 'Бесплатно' }
                ].map((p) => (
                  <Chip key={p.k} label={p.l} small onGrey active={fPrice === p.k} onClick={() => togglePrice(p.k)} />
                ))}
              </div>
              <div className="ts-filter-label">Уровень</div>
              <div className="ts-filter-chips col">
                {[
                  { k: 'local' as const, l: 'Локальные' },
                  { k: 'intl' as const, l: 'Международные' }
                ].map((p) => (
                  <Chip key={p.k} label={p.l} small onGrey active={fLevel === p.k} onClick={() => toggleLevel(p.k)} />
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <div className="ts-mobile-topbar">
        <header className="ts-mobile-pageheader">
          <div className="ts-mobile-pagetitle-wrap">
            <div className="ts-mobile-pagetitle">{pageTitle}</div>
            {subLabel && <div className="ts-mobile-pagesubtitle">{subLabel}</div>}
          </div>
          {(isOpps || isVote) && (
            <button className="ts-mobile-hamburger" aria-label="Фильтры" onClick={() => setMobileFiltersOpen(true)}>
              <svg width="20" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="0" y1="1" x2="20" y2="1" />
                <line x1="0" y1="8" x2="20" y2="8" />
                <line x1="0" y1="15" x2="20" y2="15" />
              </svg>
              {activeFilterCount > 0 && <span className="ts-mobile-hamburger-badge">{activeFilterCount}</span>}
            </button>
          )}
        </header>

        {isOpps && (
          <div className="ts-mobile-subtabs">
            <button
              className={`ts-mobile-subtab${!category ? ' active' : ''}`}
              onClick={() => navigate({ pathname: '/opportunities', search: carryCatalogSearch(params.toString()) })}
            >
              Все
            </button>
            {NAV_CATS.map((c) => (
              <button
                key={c.key}
                className={`ts-mobile-subtab${category === c.key ? ' active' : ''}`}
                onClick={() =>
                  navigate({ pathname: `/opportunities/${c.key}`, search: carryCatalogSearch(params.toString()) })
                }
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isOpps && !authLoading && !session && <MobileSignup />}
      {isOpps && !authLoading && <MobileInstall />}

      {isOpps && (
        <div className={`ts-catalog-toolbar${isInternships || isVolunteering ? ' with-switches' : ''}`}>
          <div className="ts-search">
            <svg className="ts-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="ts-search-input"
              type="search"
              maxLength={100}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              placeholder="Поиск по названию и описанию"
              aria-label="Поиск по возможностям"
            />
            {searchInput && (
              <button className="ts-search-clear" aria-label="Очистить поиск" onClick={() => setSearchInput('')}>
                ×
              </button>
            )}
          </div>
          <div className="ts-sort-seg" role="group" aria-label="Сортировка и подбор">
            <button
              className={`ts-sort-seg-btn${sort === 'deadline' ? ' active' : ''}`}
              aria-pressed={sort === 'deadline'}
              onClick={() => setSingle('sort', sort === 'deadline' ? null : 'deadline')}
            >
              Скоро дедлайн
            </button>
            <button
              className={`ts-sort-seg-btn${recommended ? ' active' : ''}`}
              aria-pressed={recommended}
              onClick={() => {
                if (!recommended) trackFeature('recommended_open');
                setSingle('rec', recommended ? null : '1');
              }}
            >
              Рекомендованные
            </button>
          </div>
          {isInternships && (
            <>
              <SwitchFilter
                label="Где стажировка"
                options={INTERNSHIP_PLACES}
                value={fPlace}
                onChange={(v) => setCategoryFilter('place', 'internship_place', v)}
              />
              <SwitchFilter
                label="Оплата стажировки"
                options={INTERNSHIP_PAYS}
                value={fPay}
                onChange={(v) => setCategoryFilter('pay', 'internship_pay', v)}
              />
            </>
          )}
          {isVolunteering && (
            <SwitchFilter
              label="Какое волонтёрство"
              options={VOLUNTEER_KINDS}
              value={fKind}
              onChange={(v) => setCategoryFilter('kind', 'volunteer_kind', v)}
            />
          )}
          {(anyActive || isInternships || isVolunteering) && (
            <button className={`ts-reset-all${anyActive ? '' : ' idle'}`} onClick={resetAll}>
              Сбросить всё
            </button>
          )}
          <button className="ts-view-toggle" onClick={() => setSingle('view', calendarView ? null : 'calendar')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {calendarView ? (
                <path d="M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z" strokeLinejoin="round" />
              ) : (
                <>
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 10h18M8 3v4M16 3v4" />
                </>
              )}
            </svg>
            {calendarView ? 'Карточки' : 'Календарь'}
          </button>
        </div>
      )}

      {(isOpps || isVote) && mobileFiltersOpen && (
        <div className="ts-mobile-filter-overlay" onClick={() => setMobileFiltersOpen(false)}>
          <div className="ts-mobile-filter-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ts-mobile-filter-handle" />
            <div className="ts-mobile-filter-title">Фильтры</div>

            <div className="ts-mobile-filter-group">
              <div className="ts-mobile-filter-group-label">Тема</div>
              <div className="ts-mobile-filter-chips">
                {THEME_FILTERS.map((t) => (
                  <Chip key={t.key} label={t.label} active={fThemes.includes(t.key)} onClick={() => toggleTheme(t.key)} />
                ))}
              </div>
            </div>

            <div className="ts-mobile-filter-group">
              <div className="ts-mobile-filter-group-label">Возраст</div>
              <div className="ts-mobile-filter-age-row">
                <input
                  className="ts-mobile-age-input"
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value.replace(/[^0-9-]/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyAge();
                  }}
                  placeholder="15 или 12-15"
                />
                <button className="ts-mobile-age-apply" onClick={applyAge}>
                  Применить
                </button>
              </div>
              <div className="ts-mobile-filter-hint">{ageApplied ? `фильтр: ${ageApplied}` : 'например 15 или 12-15'}</div>
            </div>

            <div className="ts-mobile-filter-group">
              <div className="ts-mobile-filter-group-label">Формат</div>
              <div className="ts-mobile-filter-chips">
                {EVENT_MODES.map((m) => (
                  <Chip key={m.key} label={m.label} active={fModes.includes(m.key)} onClick={() => toggleMode(m.key)} />
                ))}
              </div>
            </div>

            <div className="ts-mobile-filter-group">
              <div className="ts-mobile-filter-group-label">Цена</div>
              <div className="ts-mobile-filter-chips">
                {[
                  { k: 'paid' as const, l: 'Платно' },
                  { k: 'free' as const, l: 'Бесплатно' }
                ].map((p) => (
                  <Chip key={p.k} label={p.l} active={fPrice === p.k} onClick={() => togglePrice(p.k)} />
                ))}
              </div>
            </div>

            <div className="ts-mobile-filter-group">
              <div className="ts-mobile-filter-group-label">Уровень</div>
              <div className="ts-mobile-filter-chips">
                {[
                  { k: 'local' as const, l: 'Локальные' },
                  { k: 'intl' as const, l: 'Международные' }
                ].map((p) => (
                  <Chip key={p.k} label={p.l} active={fLevel === p.k} onClick={() => toggleLevel(p.k)} />
                ))}
              </div>
            </div>

            <div className="ts-mobile-filter-actions">
              <button className="ts-mobile-filter-reset" onClick={resetAll}>
                Сбросить
              </button>
              <button className="ts-mobile-filter-apply" onClick={() => setMobileFiltersOpen(false)}>
                Показать
              </button>
            </div>
          </div>
        </div>
      )}

      {isVote && (
        <div className="ts-cat-chip-row">
          {NAV_CATS.map((c) => (
            <Chip key={c.key} label={c.label} active={fCats.includes(c.key)} onClick={() => toggleCat(c.key)} />
          ))}
        </div>
      )}

      {showInitialLoader && <Loader inline />}

      {!showInitialLoader && isEmpty && (
        <div className="ts-empty">
          <div>
            {recBlocked ? (
              <>
                <div className="ts-empty-title">
                  {recBlocked === 'login' ? 'Войдите, чтобы увидеть рекомендации' : 'Расскажите, что вам интересно'}
                </div>
                <div className="ts-empty-hint">Подберём возможности по вашим интересам и возрасту</div>
                <div className="ts-empty-actions">
                  <button
                    className="ts-btn-outline small"
                    onClick={() => navigate(recBlocked === 'login' ? '/auth' : '/profile/interests')}
                  >
                    {recBlocked === 'login' ? 'Войти' : 'Настроить интересы'}
                  </button>
                </div>
              </>
            ) : !isNews && loadError ? (
              <>
                <div className="ts-empty-title">Не удалось загрузить мероприятия</div>
                <div className="ts-empty-hint">Проверьте соединение с интернетом и попробуйте ещё раз</div>
                <div className="ts-empty-actions">
                  <button className="ts-btn-outline small" onClick={retryEvents}>
                    Повторить попытку
                  </button>
                </div>
              </>
            ) : isFav ? (
              <>
                <div className="ts-empty-title">Ничего нет</div>
                <div className="ts-empty-hint">Отмечайте мероприятия звездой — они появятся здесь</div>
              </>
            ) : qApplied ? (
              <>
                <div className="ts-empty-title">Ничего не нашли по запросу «{qApplied}»</div>
                <div className="ts-empty-actions">
                  <button className="ts-btn-outline small" onClick={clearSearchOnly}>
                    Очистить поиск
                  </button>
                  {nonSearchFilterCount > 0 && (
                    <button className="ts-btn-outline small" onClick={resetFiltersKeepSearch}>
                      Сбросить фильтры
                    </button>
                  )}
                </div>
              </>
            ) : recommended && activeFilterCount === 0 ? (
              <>
                <div className="ts-empty-title">Пока нет подходящих возможностей</div>
                <div className="ts-empty-hint">Загляните позже или добавьте другие интересы</div>
                <div className="ts-empty-actions">
                  <button className="ts-btn-outline small" onClick={() => navigate('/profile/interests')}>
                    Изменить интересы
                  </button>
                </div>
              </>
            ) : anyActive ? (
              <>
                <div className="ts-empty-title">Ничего не подошло под фильтры</div>
                <div className="ts-empty-actions">
                  <button className="ts-btn-outline small" onClick={resetAll}>
                    Сбросить фильтры
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="ts-empty-title">Ничего нет</div>
                <div className="ts-empty-hint">Здесь пока пусто — загляните позже</div>
              </>
            )}
          </div>
        </div>
      )}

      {!isEmpty && isNews && (
        <div className="ts-card-grid">
          {news.map((n) => (
            <NewsCard key={n.id} item={n} viewCount={isSuperAdmin ? cardViewCounts[cardViewKey('news', n.id)] : undefined} />
          ))}
        </div>
      )}

      {!showInitialLoader && !isEmpty && calendarView && (
        <div style={loading ? { opacity: 0.45, pointerEvents: 'none', transition: 'opacity .15s' } : undefined}>
          <EventCalendar events={events} category={category} favorites={favorites} onToggleFav={toggle} />
        </div>
      )}

      {!showInitialLoader && !isEmpty && !isNews && !calendarView && (
        <div
          className="ts-card-grid"
          /* Dim + lock the grid while a request is in flight so a search never
             flashes the previous/unfiltered list as if it were the result. */
          style={loading ? { opacity: 0.45, pointerEvents: 'none', transition: 'opacity .15s' } : undefined}
        >
          {favEvents.map((e, index) => (
            <EventCard
              key={e.id}
              event={e}
              onOpen={() => openEvent(e.id)}
              isVoteMode={isVote}
              favActive={favorites.has(e.id)}
              onToggleFav={() => toggle(e.id)}
              rating={ratings[e.id] ?? 0}
              onRate={(n) => rate(e.id, n)}
              viewCount={isSuperAdmin ? cardViewCounts[cardViewKey('event', e.id)] : undefined}
              priority={index < 4}
              admin={
                canEditCards
                  ? {
                      onEdit: () => setEditTarget(e),
                      onCheck: hasPerm('checks') ? () => setCheckTarget(e) : undefined,
                      onArchive: () => setConfirmTarget({ event: e, kind: 'archive' }),
                      onMoveToVoting: () => setConfirmTarget({ event: e, kind: 'voting' }),
                      onDelete: () => setConfirmTarget({ event: e, kind: 'delete' })
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}

      {catSeo && !qApplied && (
        <p
          className="ts-grid-intro"
          style={{ maxWidth: 820, margin: '24px auto 32px', textAlign: 'center', lineHeight: 1.5, opacity: 0.85 }}
        >
          {catSeo.intro}
        </p>
      )}

      {confirmTarget && (
        <ConfirmDialog
          title={CONFIRM_COPY[confirmTarget.kind].title}
          message={CONFIRM_COPY[confirmTarget.kind].message(confirmTarget.event.title)}
          confirmLabel={CONFIRM_COPY[confirmTarget.kind].confirmLabel}
          danger={confirmTarget.kind === 'delete'}
          onConfirm={runConfirmedAction}
          onCancel={() => setConfirmTarget(null)}
        />
      )}

      {editTarget && (
        <EditEventModal
          event={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={(updated) => setEditedEvents((prev) => ({ ...prev, [updated.id]: updated }))}
        />
      )}

      {checkTarget && <CheckEventDialog event={checkTarget} onClose={() => setCheckTarget(null)} />}

      {!calendarView && <CardSizeSlider />}
    </div>
  );
}
