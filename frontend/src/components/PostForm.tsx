import { useState, type Dispatch, type SetStateAction } from 'react';
import { Chip } from './Chip';
import { ImageUploadField } from './ImageUploadField';
import { useAuth } from '../contexts/AuthContext';
import { CATS, EVENT_MODES, INTERESTS, INTERNSHIP_PAYS, INTERNSHIP_PLACES, VOLUNTEER_KINDS } from '../data/constants';
import type { EventItem, PostFormValue } from '../types';

const FORMATS = ['Личное', 'Командное'];
const PRICES = [
  { k: 'free' as const, l: 'Бесплатно' },
  { k: 'paid' as const, l: 'Платно' }
];
const LEVELS = [
  { k: 'local' as const, l: 'Локальное' },
  { k: 'intl' as const, l: 'Международное' }
];

function parseAge(raw: string): number | '' {
  if (raw === '') return '';
  const n = Number(raw);
  if (Number.isNaN(n)) return '';
  return Math.min(99, Math.max(0, Math.trunc(n)));
}

export interface PostFormFieldsProps {
  value: PostFormValue;
  onChange: Dispatch<SetStateAction<PostFormValue>>;
  /**
   * Admin-only surfaces: several categories at once, plus the "Организатор"
   * name/link fields. The public submission form leaves this off.
   */
  admin?: boolean;
}

/** event_time is one text column: "18:00" or, for a one-day event, "18:00–20:00". */
function splitTime(t: string): [string, string] {
  const [start = '', end = ''] = t.split(/\s*[–-]\s*/);
  return [start, end];
}
function joinTime(start: string, end: string): string {
  return start && end ? `${start}–${end}` : start || '';
}

export function PostSiteInfo({ value: form, onChange: setForm, admin = false }: PostFormFieldsProps) {
  const { isSuperAdmin } = useAuth();
  const ageUnknown = !!form.ageUnknown;
  const [dateRange, setDateRange] = useState(() => !!form.eventDateEnd);
  const [timeStart, timeEnd] = splitTime(form.eventTime);
  const anyAge =
    !ageUnknown && form.ageMin !== '' && form.ageMax !== '' && Number(form.ageMin) === 0 && Number(form.ageMax) === 99;

  function toggleDateRange() {
    setDateRange((r) => {
      const next = !r;
      if (!next) setForm((v) => ({ ...v, eventDateEnd: '' }));
      // A time range only makes sense for a single day — keep just the start time for a date range.
      else setForm((v) => ({ ...v, eventTime: splitTime(v.eventTime)[0] }));
      return next;
    });
  }

  return (
    <div className="ts-field-group">
      {admin && (
        <div>
          <div className="ts-field-label">Организатор</div>
          <div className="ts-form-stack">
            <input
              className="ts-input"
              placeholder="Название организации"
              value={form.organizerName}
              onChange={(e) => setForm((v) => ({ ...v, organizerName: e.target.value }))}
            />
            <input
              className="ts-input"
              placeholder="Ссылка на организатора"
              value={form.organizerUrl}
              onChange={(e) => setForm((v) => ({ ...v, organizerUrl: e.target.value }))}
            />
          </div>
          <div className="ts-hint">Показывается в левом верхнем углу карточки и ведёт по ссылке.</div>
        </div>
      )}
      {admin && (
        <div>
          <div className="ts-field-label">Приоритет</div>
          <div className="ts-priority" role="radiogroup" aria-label="Приоритет">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={form.priority === n}
                aria-label={`Приоритет ${n}`}
                className={`ts-priority-dot${n <= form.priority ? ' on' : ''}`}
                onClick={() => setForm((v) => ({ ...v, priority: n }))}
              />
            ))}
          </div>
          <div className="ts-hint">Чем больше точек, тем выше событие в списке и в рекомендациях на главной.</div>
        </div>
      )}
      <div>
        <div className="ts-field-label">{admin ? 'Категории' : 'Категория'}</div>
        <div className="ts-filter-chips">
          {CATS.map((c) => (
            <Chip
              key={c.key}
              label={c.label}
              active={form.categories.includes(c.key)}
              onClick={() =>
                setForm((v) => ({
                  ...v,
                  categories: admin
                    ? v.categories.includes(c.key)
                      ? v.categories.filter((x) => x !== c.key)
                      : [...v.categories, c.key]
                    : [c.key]
                }))
              }
            />
          ))}
        </div>
        {form.categories.includes('volunteering') && (
          <div style={{ marginTop: 14 }}>
            <div className="ts-field-label">Какое волонтёрство</div>
            <div className="ts-filter-chips">
              {VOLUNTEER_KINDS.map((k) => (
                <Chip
                  key={k.key}
                  label={k.label}
                  active={form.volunteerKind === k.key}
                  onClick={() => setForm((v) => ({ ...v, volunteerKind: k.key }))}
                />
              ))}
            </div>
          </div>
        )}
        {form.categories.includes('internship') && (
          <div style={{ marginTop: 14 }}>
            <div className="ts-field-label">Где стажировка</div>
            <div className="ts-filter-chips">
              {INTERNSHIP_PLACES.map((p) => (
                <Chip
                  key={p.key}
                  label={p.label}
                  active={form.internshipPlace === p.key}
                  onClick={() => setForm((v) => ({ ...v, internshipPlace: p.key }))}
                />
              ))}
            </div>
            <div className="ts-field-label" style={{ marginTop: 14 }}>Оплата стажировки</div>
            <div className="ts-filter-chips">
              {INTERNSHIP_PAYS.map((p) => (
                <Chip
                  key={p.key}
                  label={p.label}
                  active={form.internshipPay === p.key}
                  onClick={() => setForm((v) => ({ ...v, internshipPay: p.key }))}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      <div>
        <div className="ts-field-label">Тема</div>
        <div className="ts-filter-chips">
          {INTERESTS.map((c) => (
            <Chip
              key={c.key}
              label={c.label}
              active={form.themes.includes(c.key)}
              onClick={() =>
                setForm((v) => ({
                  ...v,
                  themes: v.themes.includes(c.key) ? v.themes.filter((x) => x !== c.key) : [...v.themes, c.key]
                }))
              }
            />
          ))}
        </div>
      </div>
      <div>
        <div className="ts-field-label">Возраст</div>
        <div className="ts-filter-chips" style={{ marginBottom: anyAge || ageUnknown ? 0 : 12 }}>
          <Chip
            label="Любой"
            active={anyAge}
            onClick={() =>
              setForm((v) => ({ ...v, ageUnknown: false, ...(anyAge ? { ageMin: '', ageMax: '' } : { ageMin: 0, ageMax: 99 }) }))
            }
          />
          {/* Other admins see it only on an event that already has it, and can only switch it off. */}
          {admin && (isSuperAdmin || ageUnknown) && (
            <Chip
              label="Не указано"
              active={ageUnknown}
              onClick={() =>
                setForm((v) =>
                  ageUnknown
                    ? { ...v, ageUnknown: false, ageMin: '', ageMax: '' }
                    : { ...v, ageUnknown: true, ageMin: 0, ageMax: 99 }
                )
              }
            />
          )}
        </div>
        {!anyAge && !ageUnknown && (
          <div className="ts-date-row">
            <label className="ts-date-field">
              Возраст от
              <input
                className="ts-input"
                type="number"
                min={0}
                max={99}
                value={form.ageMin}
                onChange={(e) => setForm((v) => ({ ...v, ageMin: parseAge(e.target.value) }))}
              />
            </label>
            <label className="ts-date-field">
              Возраст до
              <input
                className="ts-input"
                type="number"
                min={0}
                max={99}
                value={form.ageMax}
                onChange={(e) => setForm((v) => ({ ...v, ageMax: parseAge(e.target.value) }))}
              />
            </label>
          </div>
        )}
      </div>
      <div>
        <div className="ts-field-label">Формат</div>
        <div className="ts-filter-chips">
          {EVENT_MODES.map((m) => (
            <Chip
              key={m.key}
              label={m.label}
              active={form.modes.includes(m.key)}
              onClick={() =>
                setForm((v) => ({
                  ...v,
                  modes: v.modes.includes(m.key) ? v.modes.filter((x) => x !== m.key) : [...v.modes, m.key]
                }))
              }
            />
          ))}
        </div>
        <div className="ts-hint">Для гибридного формата выберите оба.</div>
      </div>
      <div>
        <div className="ts-field-label">Участие</div>
        <div className="ts-filter-chips">
          {FORMATS.map((f) => (
            <Chip key={f} label={f} active={form.format === f} onClick={() => setForm((v) => ({ ...v, format: f }))} />
          ))}
        </div>
      </div>
      <div>
        <div className="ts-field-label">Цена</div>
        <div className="ts-filter-chips">
          {PRICES.map((p) => (
            <Chip key={p.k} label={p.l} active={form.price === p.k} onClick={() => setForm((v) => ({ ...v, price: p.k }))} />
          ))}
        </div>
        {form.price === 'paid' && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <input
                className="ts-input"
                style={{ flex: 1, minWidth: 150 }}
                placeholder="Стоимость, сом"
                value={form.cost}
                onChange={(e) => setForm((v) => ({ ...v, cost: e.target.value }))}
              />
              <Chip label="Благотворительное мероприятие" active={form.charity} onClick={() => setForm((v) => ({ ...v, charity: !v.charity }))} />
            </div>
            {form.charity && (
              <div className="ts-hint" style={{ marginTop: 10 }}>
                Понадобится подтверждение — администратор свяжется с вами, чтобы его получить.
              </div>
            )}
          </div>
        )}
      </div>
      <div>
        <div className="ts-field-label">Уровень мероприятия</div>
        <div className="ts-filter-chips">
          {LEVELS.map((l) => (
            <Chip key={l.k} label={l.l} active={form.level === l.k} onClick={() => setForm((v) => ({ ...v, level: l.k }))} />
          ))}
        </div>
      </div>
      <div>
        <div className="ts-date-row">
          <label className="ts-date-field">
            {dateRange ? 'Дата начала' : 'Дата мероприятия'} (необязательно)
            <input
              type="date"
              className="ts-input"
              value={form.eventDate}
              onChange={(e) => setForm((v) => ({ ...v, eventDate: e.target.value }))}
            />
          </label>
          {dateRange && (
            <label className="ts-date-field">
              Дата окончания
              <input
                type="date"
                className="ts-input"
                value={form.eventDateEnd}
                onChange={(e) => setForm((v) => ({ ...v, eventDateEnd: e.target.value }))}
              />
            </label>
          )}
          <label className="ts-date-field">
            {dateRange ? 'Время (необязательно)' : 'Начало (необязательно)'}
            <input
              type="time"
              className="ts-input"
              value={timeStart}
              onChange={(e) => setForm((v) => ({ ...v, eventTime: joinTime(e.target.value, dateRange ? '' : splitTime(v.eventTime)[1]) }))}
            />
          </label>
          {!dateRange && (
            <label className="ts-date-field">
              Конец (необязательно)
              <input
                type="time"
                className="ts-input"
                value={timeEnd}
                disabled={!timeStart}
                onChange={(e) => setForm((v) => ({ ...v, eventTime: joinTime(splitTime(v.eventTime)[0], e.target.value) }))}
              />
            </label>
          )}
        </div>
        <button type="button" className="ts-btn-outline small" style={{ marginTop: 10 }} onClick={toggleDateRange}>
          {dateRange ? 'Указать одну дату' : 'Указать две даты'}
        </button>
      </div>
      <div className="ts-date-row">
        <label className="ts-date-field">
          Дедлайн регистрации (необязательно)
          <input
            type="date"
            className="ts-input"
            value={form.deadlineDate}
            onChange={(e) => setForm((v) => ({ ...v, deadlineDate: e.target.value }))}
          />
        </label>
      </div>
    </div>
  );
}

export function PostCardInfo({ value: form, onChange: setForm }: PostFormFieldsProps) {
  const extraLinks = form.extraLinks.length ? form.extraLinks : [{ title: '', url: '' }];

  function updateExtraLink(i: number, patch: Partial<{ title: string; url: string }>) {
    setForm((v) => ({
      ...v,
      extraLinks: (v.extraLinks.length ? v.extraLinks : [{ title: '', url: '' }]).map((l, j) =>
        j === i ? { ...l, ...patch } : l
      )
    }));
  }

  function addExtraLink() {
    setForm((v) => ({ ...v, extraLinks: [...(v.extraLinks.length ? v.extraLinks : [{ title: '', url: '' }]), { title: '', url: '' }] }));
  }

  function removeExtraLink(i: number) {
    setForm((v) => ({ ...v, extraLinks: v.extraLinks.filter((_, j) => j !== i) }));
  }

  return (
    <>
      <ImageUploadField value={form.imageUrl} onChange={(imageUrl) => setForm((v) => ({ ...v, imageUrl }))} />
      <div className="ts-hint">Фото обязательно. Подойдёт любой формат, фото не обрезается</div>
      <div className="ts-form-stack">
        <input className="ts-input" placeholder="Название" value={form.title} onChange={(e) => setForm((v) => ({ ...v, title: e.target.value }))} />
        <input
          className="ts-input"
          placeholder="Адрес (необязательно)"
          value={form.address}
          onChange={(e) => setForm((v) => ({ ...v, address: e.target.value }))}
        />
        <input
          className="ts-input"
          placeholder="Для кого (необязательно)"
          value={form.audience}
          onChange={(e) => setForm((v) => ({ ...v, audience: e.target.value }))}
        />
        <textarea
          className="ts-textarea"
          placeholder="Описание"
          rows={4}
          value={form.description}
          onChange={(e) => setForm((v) => ({ ...v, description: e.target.value }))}
        />
        <div style={{ marginTop: 6, fontFamily: "'Open Sans',sans-serif", fontSize: 16 }}>Дополнительные ссылки</div>
        <input
          className="ts-input"
          placeholder="Ссылка на регистрацию"
          value={form.registrationUrl}
          onChange={(e) => setForm((v) => ({ ...v, registrationUrl: e.target.value }))}
        />
        {extraLinks.map((link, i) => (
          <div className="ts-link-row" key={i}>
            <input
              className="ts-input"
              placeholder="Название ссылки"
              value={link.title}
              onChange={(e) => updateExtraLink(i, { title: e.target.value })}
            />
            <input
              className="ts-input"
              placeholder="URL"
              value={link.url}
              onChange={(e) => updateExtraLink(i, { url: e.target.value })}
            />
            <button
              type="button"
              className="ts-link-remove"
              aria-label="Удалить ссылку"
              onClick={() => removeExtraLink(i)}
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" className="ts-btn-outline small" style={{ alignSelf: 'flex-start' }} onClick={addExtraLink}>
          + Добавить ссылку
        </button>
        <input
          className="ts-input"
          placeholder="Instagram"
          value={form.instagram}
          onChange={(e) => setForm((v) => ({ ...v, instagram: e.target.value }))}
        />
        <input
          className="ts-input"
          placeholder="Telegram"
          value={form.telegram}
          onChange={(e) => setForm((v) => ({ ...v, telegram: e.target.value }))}
        />
      </div>
    </>
  );
}

export function emptyPostForm(): PostFormValue {
  return {
    imageUrl: null,
    title: '',
    categories: [],
    themes: [],
    modes: [],
    ageMin: 0,
    ageMax: 0,
    format: '',
    price: null,
    cost: '',
    charity: false,
    level: null,
    internshipPlace: null,
    internshipPay: null,
    volunteerKind: null,
    eventDate: '',
    eventDateEnd: '',
    eventTime: '',
    deadlineDate: '',
    address: '',
    audience: '',
    description: '',
    organizerName: '',
    organizerUrl: '',
    priority: 1,
    registrationUrl: '',
    extraLinks: [{ title: '', url: '' }],
    instagram: '',
    telegram: ''
  };
}

/** Coerces the "empty while typing" age state to a number before sending to the API,
 *  and drops any extra-link row the admin/user left blank. */
export function postFormPayload(form: PostFormValue) {
  return {
    ...form,
    category: form.categories[0] ?? '',
    categories: form.categories,
    internshipPlace: form.categories.includes('internship') ? form.internshipPlace : null,
    internshipPay: form.categories.includes('internship') ? form.internshipPay : null,
    volunteerKind: form.categories.includes('volunteering') ? form.volunteerKind : null,
    ageMin: form.ageMin === '' ? 0 : form.ageMin,
    ageMax: form.ageMax === '' ? 0 : form.ageMax,
    charity: form.price === 'paid' ? form.charity : false,
    extraLinks: form.extraLinks
      .filter((l) => l.url.trim())
      .map((l) => ({ title: l.title.trim() || null, url: l.url.trim() }))
  };
}

/** Pre-fills the shared form when editing an already-published event. */
export function eventToPostForm(event: EventItem): PostFormValue {
  return {
    imageUrl: event.imageUrl,
    title: event.title,
    categories: event.categories,
    themes: event.themes,
    modes: event.modes ?? [],
    ageMin: event.ageMin,
    ageMax: event.ageMax,
    ageUnknown: event.ageUnknown ?? false,
    format: event.format,
    price: event.price,
    cost: event.cost ?? '',
    charity: event.charity,
    level: event.level,
    internshipPlace: event.internshipPlace ?? null,
    internshipPay: event.internshipPay ?? null,
    volunteerKind: event.volunteerKind ?? null,
    eventDate: event.eventDate ?? '',
    eventDateEnd: event.eventDateEnd ?? '',
    eventTime: event.eventTime ?? '',
    deadlineDate: event.deadlineDate ?? '',
    address: event.place,
    audience: event.audience ?? '',
    description: event.description,
    organizerName: event.organizerName ?? '',
    organizerUrl: event.organizerUrl ?? '',
    priority: event.priority ?? 1,
    registrationUrl: event.registrationUrl ?? '',
    extraLinks: event.extraLinks.length
      ? event.extraLinks.map((l) => ({ title: l.title ?? '', url: l.url }))
      : [{ title: '', url: '' }],
    instagram: event.instagram ?? '',
    telegram: event.telegram ?? ''
  };
}
