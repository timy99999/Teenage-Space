import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useUI } from '../contexts/UIContext';
import { CATS } from '../data/constants';
import { Chip } from './Chip';
import { ConfirmDialog } from './ConfirmDialog';
import type { EventSource } from '../types';

const LANGS = [
  { key: 'ru', label: 'Русский' },
  { key: 'ky', label: 'Кыргызский' },
  { key: 'en', label: 'Английский' }
];

const FILTERS = {
  all: 'Все',
  due: 'Пора проверить',
  auto: 'Автоматически',
  manual: 'Вручную',
  off: 'Отключённые'
};
type Filter = keyof typeof FILTERS;

type SourceForm = Omit<EventSource, 'id' | 'enabled' | 'lastCheckedAt'>;

const EMPTY: SourceForm = {
  name: '',
  url: '',
  categories: [],
  region: 'Кыргызстан',
  languages: ['ru'],
  access: 'auto',
  checkEveryDays: 7,
  note: ''
};

const DAY = 24 * 60 * 60 * 1000;

function isDue(s: EventSource): boolean {
  if (!s.enabled) return false;
  return !s.lastCheckedAt || Date.now() - Date.parse(s.lastCheckedAt) >= s.checkEveryDays * DAY;
}

function matches(s: EventSource, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'due') return isDue(s);
  if (filter === 'off') return !s.enabled;
  return s.access === filter;
}

function labels(keys: string[], dict: { key: string; label: string }[]): string {
  return keys.map((k) => dict.find((d) => d.key === k)?.label ?? k).join(', ');
}

function toggled(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

export function SourcesManager() {
  const { flash } = useUI();
  const [sources, setSources] = useState<EventSource[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [editId, setEditId] = useState<string | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventSource | null>(null);

  const reload = useCallback(async () => {
    try {
      setSources(await api.get<EventSource[]>('/admin/sources', { noCache: true }));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      flash(done);
      await reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  }

  if (!sources) {
    return <div className="ts-center-note">{failed ? 'Не удалось загрузить источники' : 'Загрузка...'}</div>;
  }

  const shown = sources.filter((s) => matches(s, filter));

  return (
    <section className="ts-account-section">
      <div className="desc" style={{ marginBottom: 14 }}>
        Сайты и каналы, где мы ищем новые мероприятия. Метка «Автоматически» значит, что страницу может прочитать программа; сама проверка по расписанию пока не запущена.
      </div>
      <div className="ts-filter-chips" style={{ marginBottom: 14 }}>
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <Chip
            key={f}
            label={`${FILTERS[f]} · ${sources.filter((s) => matches(s, f)).length}`}
            active={filter === f}
            onClick={() => setFilter(f)}
          />
        ))}
      </div>

      {editId === 'new' ? (
        <SourceFormRow onDone={() => setEditId(null)} onSaved={reload} flash={flash} />
      ) : (
        <button className="ts-btn-outline small" style={{ marginBottom: 14 }} onClick={() => setEditId('new')}>
          Добавить источник
        </button>
      )}

      {shown.map((s) =>
        editId === s.id ? (
          <SourceFormRow key={s.id} source={s} onDone={() => setEditId(null)} onSaved={reload} flash={flash} />
        ) : (
          <div className="ts-request-row" key={s.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <a className="ts-request-title" href={s.url} target="_blank" rel="noopener noreferrer">
                {s.name}
              </a>
              {isDue(s) && <span className="ts-badge pending">Пора проверить</span>}
              <span className="ts-badge">{s.access === 'auto' ? 'Автоматически' : 'Вручную'}</span>
              <span className={`ts-badge ${s.enabled ? 'approved' : 'rejected'}`}>
                {s.enabled ? 'Включён' : 'Отключён'}
              </span>
            </div>
            <div className="desc">
              {[labels(s.categories, CATS), s.region, labels(s.languages, LANGS)].filter(Boolean).join(' · ')}
              <br />
              Раз в {s.checkEveryDays} дн. · последняя проверка:{' '}
              {s.lastCheckedAt ? new Date(s.lastCheckedAt).toLocaleDateString('ru-RU') : 'не было'}
              {s.note && (
                <>
                  <br />
                  {s.note}
                </>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="ts-btn-outline small"
                onClick={() => run(() => api.post(`/admin/sources/${s.id}/checked`), 'Отмечено как проверенное')}
              >
                Проверено
              </button>
              <button className="ts-btn-outline small" onClick={() => setEditId(s.id)}>
                Редактировать
              </button>
              <button
                className="ts-btn-outline small"
                onClick={() =>
                  run(
                    () => api.patch(`/admin/sources/${s.id}/enabled`, { enabled: !s.enabled }),
                    s.enabled ? 'Источник отключён' : 'Источник включён'
                  )
                }
              >
                {s.enabled ? 'Отключить' : 'Включить'}
              </button>
              <button className="ts-btn-outline small danger" onClick={() => setDeleteTarget(s)}>
                Удалить
              </button>
            </div>
          </div>
        )
      )}
      {shown.length === 0 && <div className="ts-center-note">Источников нет</div>}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить источник?"
          message={`«${deleteTarget.name}» будет удалён из списка. Чтобы временно не проверять его, отключите.`}
          confirmLabel="Удалить"
          danger
          onConfirm={() => {
            const { id } = deleteTarget;
            setDeleteTarget(null);
            run(() => api.del(`/admin/sources/${id}`), 'Источник удалён');
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}

function SourceFormRow({
  source,
  onDone,
  onSaved,
  flash
}: {
  source?: EventSource;
  onDone: () => void;
  onSaved: () => Promise<void>;
  flash: (text: string) => void;
}) {
  const [form, setForm] = useState<SourceForm>(() => {
    if (!source) return EMPTY;
    const { id: _id, enabled: _enabled, lastCheckedAt: _checked, ...rest } = source;
    return rest;
  });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<SourceForm>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    const body = { ...form, name: form.name.trim(), url: form.url.trim() };
    if (!body.name || !body.url) {
      flash('Укажите название и ссылку');
      return;
    }
    setSaving(true);
    try {
      if (source) await api.put(`/admin/sources/${source.id}`, body);
      else await api.post('/admin/sources', body);
      flash(source ? 'Источник обновлён' : 'Источник добавлен');
      await onSaved();
      onDone();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
      setSaving(false);
    }
  }

  return (
    <div className="ts-request-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="ts-form-stack" style={{ maxWidth: 620 }}>
        <input className="ts-input" placeholder="Название" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        <input className="ts-input" placeholder="Ссылка" value={form.url} onChange={(e) => set({ url: e.target.value })} />
        <input className="ts-input" placeholder="Регион" value={form.region} onChange={(e) => set({ region: e.target.value })} />
        <div className="ts-field-label">Тематика</div>
        <div className="ts-filter-chips">
          {CATS.map((c) => (
            <Chip
              key={c.key}
              small
              label={c.label}
              active={form.categories.includes(c.key)}
              onClick={() => set({ categories: toggled(form.categories, c.key) })}
            />
          ))}
        </div>
        <div className="ts-field-label">Язык</div>
        <div className="ts-filter-chips">
          {LANGS.map((l) => (
            <Chip
              key={l.key}
              small
              label={l.label}
              active={form.languages.includes(l.key)}
              onClick={() => set({ languages: toggled(form.languages, l.key) })}
            />
          ))}
        </div>
        <div className="ts-field-label">Как проверять</div>
        <div className="ts-filter-chips">
          <Chip small label="Автоматически" active={form.access === 'auto'} onClick={() => set({ access: 'auto' })} />
          <Chip small label="Вручную" active={form.access === 'manual'} onClick={() => set({ access: 'manual' })} />
        </div>
        <label className="ts-field-label">
          Проверять раз в столько дней
          <input
            className="ts-input"
            type="number"
            min={1}
            max={365}
            value={form.checkEveryDays || ''}
            onChange={(e) => set({ checkEveryDays: Number(e.target.value) })}
          />
        </label>
        <textarea
          className="ts-textarea"
          rows={3}
          placeholder="Заметка: что здесь искать, на что обратить внимание"
          value={form.note}
          onChange={(e) => set({ note: e.target.value })}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="ts-btn-outline small" onClick={save} disabled={saving}>
            Сохранить
          </button>
          <button className="ts-btn-outline small" onClick={onDone}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
