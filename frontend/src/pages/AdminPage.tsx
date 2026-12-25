import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { useAdminSubmissions } from '../hooks/useAdminSubmissions';
import { useAdminAnalytics } from '../hooks/useAdminAnalytics';
import { useAdminArchivedEvents } from '../hooks/useAdminArchivedEvents';
import { useNews } from '../hooks/useNews';
import { useEducation, useEducationTracks } from '../hooks/useEducation';
import { api } from '../lib/api';
import { useReportCount } from '../hooks/useReportCount';
import { ReportBadge } from '../components/ReportBadge';
import { Chip } from '../components/Chip';
import { CATS } from '../data/constants';
import { PostSiteInfo, PostCardInfo, emptyPostForm, postFormPayload } from '../components/PostForm';
import { ImageUploadField } from '../components/ImageUploadField';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TrashIcon } from '../components/TrashIcon';
import { EditEventModal } from '../components/EditEventModal';
import { ChecksManager } from '../components/ChecksManager';
import { DraftsManager } from '../components/DraftsManager';
import { SourcesManager } from '../components/SourcesManager';
import { UsersManager } from '../components/UsersManager';
import type { AdminPermKey, AdminSubmission, EducationTrack, EventItem, MaterialItem, NewsItem, PostFormValue, SubmissionStatus } from '../types';

const TABS = [
  { key: 'moderation', label: 'Модерация', perm: 'moderation' },
  { key: 'publish-event', label: 'Опубликовать в Возможности', perm: 'publish_event' },
  { key: 'publish-news', label: 'Опубликовать новость', perm: 'publish_news' },
  { key: 'drafts', label: 'Черновики', perm: 'drafts' },
  { key: 'checks', label: 'Проверка', perm: 'checks' },
  { key: 'sources', label: 'Источники', perm: 'sources' },
  { key: 'archive', label: 'Архив', perm: 'archive' },
  { key: 'education', label: 'Образование', perm: 'education' },
  { key: 'users', label: 'Пользователи', perm: 'users' },
  { key: 'analytics', label: 'Аналитика', perm: 'analytics' }
] as const;


const STATUS_LABEL: Record<SubmissionStatus, string> = {
  pending: 'На проверке',
  approved: 'Опубликовано',
  rejected: 'Отклонено'
};

function buildFormFromSubmission(s: AdminSubmission): PostFormValue {
  return {
    imageUrl: s.imageUrl,
    title: s.title,
    categories: s.category ? [s.category] : [],
    themes: s.themes,
    modes: s.modes ?? [],
    ageMin: s.ageMin ?? 0,
    ageMax: s.ageMax ?? 0,
    format: s.format ?? '',
    price: s.price,
    cost: s.cost ?? '',
    charity: s.charity,
    level: s.level,
    internshipPlace: s.internshipPlace ?? null,
    internshipPay: s.internshipPay ?? null,
    volunteerKind: s.volunteerKind ?? null,
    eventDate: s.eventDate ?? '',
    eventDateEnd: s.eventDateEnd ?? '',
    eventTime: s.eventTime ?? '',
    deadlineDate: s.deadlineDate ?? '',
    address: s.address ?? '',
    audience: s.audience ?? '',
    description: s.description ?? '',
    organizerName: '',
    organizerUrl: '',
    priority: 1,
    registrationUrl: s.registrationUrl ?? '',
    extraLinks: s.extraLinks.length ? s.extraLinks.map((l) => ({ title: l.title ?? '', url: l.url })) : [{ title: '', url: '' }],
    instagram: s.instagram ?? '',
    telegram: s.telegram ?? ''
  };
}

export function AdminPage() {
  const { profile, isAdmin, hasPerm } = useAuth();
  const navigate = useNavigate();
  // In the address, so that a notification can open the right page.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get('tab'))?.key ?? 'moderation';
  const reports = useReportCount();

  useEffect(() => {
    if (profile && !isAdmin) navigate('/');
  }, [profile, isAdmin, navigate]);

  if (profile && !isAdmin) return null;

  const current = TABS.find((t) => t.key === tab)!;
  const allowed = hasPerm(current.perm as AdminPermKey);

  return (
    <div className="ts-page">
      <h1 className="ts-page-title">Админ-панель</h1>
      <div className="ts-theme-btns ts-admin-tabs" style={{ marginTop: 18, marginBottom: 8 }}>
        {TABS.map((t) => {
          const locked = !hasPerm(t.perm as AdminPermKey);
          return (
            <button
              key={t.key}
              className={`ts-theme-btn${tab === t.key ? ' on' : ''}${locked ? ' locked' : ''}`}
              onClick={() => setParams({ tab: t.key }, { replace: true })}
            >
              {locked && '🔒 '}
              {t.label}
              {t.key === 'checks' && <ReportBadge count={reports} />}
            </button>
          );
        })}
      </div>
      {!allowed && <div className="ts-center-note">Нет доступа</div>}
      {allowed && tab === 'moderation' && <ModerationTab />}
      {allowed && tab === 'publish-event' && <PublishEventTab />}
      {allowed && tab === 'publish-news' && <PublishNewsTab />}
      {allowed && tab === 'drafts' && <DraftsManager />}
      {allowed && tab === 'checks' && <ChecksManager />}
      {allowed && tab === 'sources' && <SourcesManager />}
      {allowed && tab === 'archive' && <ArchiveTab />}
      {allowed && tab === 'education' && <EducationTab />}
      {allowed && tab === 'users' && <UsersManager />}
      {allowed && tab === 'analytics' && <AnalyticsTab />}
    </div>
  );
}

function ModerationTab() {
  const { flash } = useUI();
  const [status, setStatus] = useState<SubmissionStatus>('pending');
  const { submissions, reload } = useAdminSubmissions(status);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="ts-account-section">
      <div className="ts-filter-chips" style={{ marginBottom: 10 }}>
        {(Object.keys(STATUS_LABEL) as SubmissionStatus[]).map((s) => (
          <Chip key={s} label={STATUS_LABEL[s]} active={status === s} onClick={() => setStatus(s)} />
        ))}
      </div>
      {submissions.map((s) => (
        <SubmissionRow
          key={s.id}
          submission={s}
          open={openId === s.id}
          onToggle={() => setOpenId(openId === s.id ? null : s.id)}
          onChanged={reload}
          flash={flash}
        />
      ))}
      {submissions.length === 0 && <div className="ts-center-note">Заявок нет</div>}
    </section>
  );
}

function SubmissionRow({
  submission: s,
  open,
  onToggle,
  onChanged,
  flash
}: {
  submission: AdminSubmission;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
  flash: (text: string) => void;
}) {
  const [edit, setEdit] = useState({
    title: s.title,
    description: s.description ?? '',
    address: s.address ?? '',
    audience: s.audience ?? ''
  });
  const [form, setForm] = useState<PostFormValue>(() => buildFormFromSubmission(s));
  const [busy, setBusy] = useState(false);

  async function saveEdit() {
    setBusy(true);
    try {
      await api.patch(`/admin/submissions/${s.id}`, edit);
      flash('Исправления сохранены');
      onChanged();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!form.title.trim() || !form.categories.length) {
      flash('Заполните название и категорию');
      return;
    }
    if (!form.imageUrl) {
      flash('Загрузите фото мероприятия');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/admin/submissions/${s.id}/publish`, postFormPayload(form));
      flash('Мероприятие опубликовано');
      onChanged();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось опубликовать');
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    setBusy(true);
    try {
      await api.post(`/admin/submissions/${s.id}/reject`);
      flash('Заявка отклонена');
      onChanged();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось отклонить');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ts-request-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="ts-request-title">{s.title}</span>
          <div style={{ marginTop: 2, fontSize: 12.5, color: 'var(--ts-muted)' }}>
            от {s.submitterUsername ?? 'неизвестно'}
            {s.submitterEmail ? ` · ${s.submitterEmail}` : ''}
          </div>
        </div>
        <span className={`ts-badge ${s.status}`}>{STATUS_LABEL[s.status]}</span>
        <button className="ts-btn-outline small" onClick={onToggle}>
          {open ? 'Свернуть' : 'Открыть'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 26 }}>
          <div>
            <div className="ts-field-label">Контакты автора (видно только админам)</div>
            <div className="desc">
              WhatsApp:{' '}
              {s.whatsappLink ? (
                <a href={s.whatsappLink} target="_blank" rel="noopener noreferrer">
                  {s.whatsapp}
                </a>
              ) : (
                s.whatsapp || '—'
              )}{' '}
              · Telegram: {s.telegram || '—'} · Instagram: {s.instagram || '—'}
            </div>
          </div>

          <div>
            <div className="ts-field-label">Исправить заявку</div>
            <div className="ts-form-stack">
              <input
                className="ts-input"
                placeholder="Название"
                value={edit.title}
                onChange={(e) => setEdit((v) => ({ ...v, title: e.target.value }))}
              />
              <input
                className="ts-input"
                placeholder="Адрес"
                value={edit.address}
                onChange={(e) => setEdit((v) => ({ ...v, address: e.target.value }))}
              />
              <input
                className="ts-input"
                placeholder="Для кого"
                value={edit.audience}
                onChange={(e) => setEdit((v) => ({ ...v, audience: e.target.value }))}
              />
              <textarea
                className="ts-textarea"
                rows={3}
                placeholder="Описание"
                value={edit.description}
                onChange={(e) => setEdit((v) => ({ ...v, description: e.target.value }))}
              />
              <button className="ts-btn-outline small" onClick={saveEdit} disabled={busy} style={{ alignSelf: 'flex-start' }}>
                Сохранить исправления
              </button>
            </div>
          </div>

          <div>
            <div className="ts-field-label">Оформить как мероприятие для публикации</div>
            <PostSiteInfo value={form} onChange={setForm} admin />
            <PostCardInfo value={form} onChange={setForm} />
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button className="ts-btn-outline" onClick={publish} disabled={busy}>
              Опубликовать
            </button>
            <button className="ts-btn-outline danger" onClick={reject} disabled={busy}>
              Отклонить
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PublishEventTab() {
  const { flash } = useUI();
  const [form, setForm] = useState<PostFormValue>(emptyPostForm);
  const [published, setPublished] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!form.title.trim()) {
      flash('Укажите название мероприятия');
      return;
    }
    if (!form.imageUrl) {
      flash('Загрузите фото мероприятия');
      return;
    }
    if (!form.categories.length) {
      flash('Заполните категорию');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/admin/events', postFormPayload(form));
      setPublished(true);
      setForm(emptyPostForm());
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось опубликовать');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <section className="ts-card-panel">
        <h2>Информация для сайта</h2>
        <div className="desc">Определяет категорию, фильтры и расположение мероприятия</div>
        <PostSiteInfo value={form} onChange={setForm} admin />
      </section>

      <section className="ts-card-panel">
        <h2>Информация для карточки</h2>
        <PostCardInfo value={form} onChange={setForm} />
        <button className="ts-btn-outline block" style={{ marginTop: 22 }} onClick={submit} disabled={submitting}>
          Опубликовать
        </button>
        {published && (
          <div className="ts-published-note">
            Мероприятие опубликовано в «Возможности».
          </div>
        )}
      </section>
    </div>
  );
}

function PublishNewsTab() {
  const { flash } = useUI();
  const { news, reload } = useNews();
  const [title, setTitle] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NewsItem | null>(null);

  async function publish() {
    if (!title || !shortDesc || !eventDate) {
      flash('Заполните заголовок, текст и дату');
      return;
    }
    if (!imageUrl) {
      flash('Загрузите фото новости');
      return;
    }
    setBusy(true);
    try {
      await api.post('/admin/news', {
        title,
        shortDesc,
        eventDate,
        imageUrl,
        linkTitle: linkTitle || null,
        linkUrl: linkUrl || null
      });
      flash('Новость опубликована');
      setTitle('');
      setShortDesc('');
      setEventDate('');
      setImageUrl(null);
      setLinkTitle('');
      setLinkUrl('');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось опубликовать');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api.del(`/admin/news/${id}`);
      flash('Новость удалена');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось удалить новость');
    }
  }

  return (
    <section className="ts-card-panel" style={{ marginTop: 20 }}>
      <h2>Новая новость</h2>
      <div className="desc">Фото и текст, без категорий и фильтров</div>
      <div className="ts-field-group">
        <ImageUploadField value={imageUrl} onChange={setImageUrl} />
        <input className="ts-input" placeholder="Заголовок" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input type="date" className="ts-input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
        <textarea
          className="ts-textarea"
          rows={4}
          placeholder="Текст новости"
          value={shortDesc}
          onChange={(e) => setShortDesc(e.target.value)}
        />
        <input
          className="ts-input"
          placeholder="Ссылка (необязательно)"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
        />
        <input
          className="ts-input"
          placeholder="Название кнопки"
          value={linkTitle}
          onChange={(e) => setLinkTitle(e.target.value)}
        />
      </div>
      <button className="ts-btn-outline block" style={{ marginTop: 22 }} onClick={publish} disabled={busy}>
        Опубликовать
      </button>

      <div style={{ marginTop: 30 }}>
        <div className="ts-field-label">Существующие новости</div>
        {news.map((n) => (
          <div className="ts-request-row" key={n.id}>
            <span className="ts-request-title">{n.title}</span>
            <button className="ts-icon-link danger" title="Удалить новость" onClick={() => setDeleteTarget(n)}>
              <TrashIcon />
            </button>
          </div>
        ))}
        {news.length === 0 && <div className="ts-center-note">Новостей нет</div>}
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить новость?"
          message={`«${deleteTarget.title}» будет удалена без возможности восстановления.`}
          confirmLabel="Удалить"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}

function ArchiveTab() {
  const { flash } = useUI();
  const { events, reload } = useAdminArchivedEvents();
  const [editTarget, setEditTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);

  async function unarchive(event: EventItem) {
    try {
      await api.post(`/admin/events/${event.id}/unarchive`);
      flash('Восстановлено');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось восстановить');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api.del(`/admin/events/${id}`);
      flash('Удалено навсегда');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось удалить');
    }
  }

  return (
    <section className="ts-account-section">
      <div className="desc" style={{ marginBottom: 10 }}>
        Скрыто с сайта, но не удалено. Можно вернуть или удалить навсегда.
      </div>
      {events.map((e) => (
        <div className="ts-request-row" key={e.id}>
          <span className="ts-request-title">{e.title}</span>
          <span className="ts-badge">
            {(e.categories.length ? e.categories : [e.category])
              .map((k) => CATS.find((c) => c.key === k)?.label ?? k)
              .join(', ')}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="ts-btn-outline small" onClick={() => setEditTarget(e)}>
              Редактировать
            </button>
            <button className="ts-btn-outline small" onClick={() => unarchive(e)}>
              Восстановить
            </button>
            <button className="ts-btn-outline small danger" onClick={() => setDeleteTarget(e)}>
              Удалить
            </button>
          </div>
        </div>
      ))}
      {events.length === 0 && <div className="ts-center-note">Архив пуст</div>}

      {editTarget && (
        <EditEventModal
          event={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => reload()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить навсегда?"
          message={`«${deleteTarget.title}» будет удалён без возможности восстановления.`}
          confirmLabel="Удалить"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}

function EducationTab() {
  const { flash } = useUI();
  const { tracks, reload } = useEducationTracks();
  const [newTitle, setNewTitle] = useState('');
  const [newIntro, setNewIntro] = useState('');
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EducationTrack | null>(null);

  async function create() {
    if (!newTitle.trim()) {
      flash('Укажите название раздела');
      return;
    }
    setCreating(true);
    try {
      await api.post('/admin/education-tracks', { title: newTitle, intro: newIntro });
      flash('Раздел создан');
      setNewTitle('');
      setNewIntro('');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось создать раздел');
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api.del(`/admin/education-tracks/${id}`);
      flash('Раздел удалён');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось удалить раздел');
    }
  }

  return (
    <section className="ts-account-section">
      <div className="desc" style={{ marginBottom: 10 }}>
        Разделы отображаются как подстраницы «Образование» в меню сайта.
      </div>
      {tracks.map((t) => (
        <div key={t.id}>
          {editId === t.id ? (
            <EducationTrackEditRow track={t} onDone={() => setEditId(null)} onSaved={reload} flash={flash} />
          ) : (
            <div className="ts-request-row">
              <span className="ts-request-title">{t.title}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="ts-btn-outline small" onClick={() => setOpenId(openId === t.id ? null : t.id)}>
                  {openId === t.id ? 'Скрыть статьи' : 'Статьи'}
                </button>
                <button className="ts-btn-outline small" onClick={() => setEditId(t.id)}>
                  Переименовать
                </button>
                <button className="ts-btn-outline small danger" onClick={() => setDeleteTarget(t)}>
                  Удалить
                </button>
              </div>
            </div>
          )}
          {openId === t.id && <TrackMaterials trackId={t.id} flash={flash} />}
        </div>
      ))}
      {tracks.length === 0 && <div className="ts-center-note">Разделов нет</div>}

      <div style={{ marginTop: 30 }}>
        <div className="ts-field-label">Новый раздел</div>
        <div className="ts-form-stack" style={{ maxWidth: 420 }}>
          <input className="ts-input" placeholder="Название" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          <input
            className="ts-input"
            placeholder="Краткое описание (необязательно)"
            value={newIntro}
            onChange={(e) => setNewIntro(e.target.value)}
          />
          <button className="ts-btn-outline small" onClick={create} disabled={creating} style={{ alignSelf: 'flex-start' }}>
            Создать
          </button>
        </div>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить раздел?"
          message={`«${deleteTarget.title}» и все материалы внутри будут удалены без возможности восстановления.`}
          confirmLabel="Удалить"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}

function EducationTrackEditRow({
  track,
  onDone,
  onSaved,
  flash
}: {
  track: EducationTrack;
  onDone: () => void;
  onSaved: () => void;
  flash: (text: string) => void;
}) {
  const [title, setTitle] = useState(track.title);
  const [intro, setIntro] = useState(track.intro);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!title.trim()) {
      flash('Укажите название раздела');
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/admin/education-tracks/${track.id}`, { title, intro });
      flash('Раздел обновлён');
      onSaved();
      onDone();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ts-request-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="ts-form-stack" style={{ maxWidth: 420 }}>
        <input className="ts-input" placeholder="Название" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="ts-input" placeholder="Краткое описание" value={intro} onChange={(e) => setIntro(e.target.value)} />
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

function bodyToText(body: string[]): string {
  return body.join('\n\n');
}

function textToBody(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function TrackMaterials({ trackId, flash }: { trackId: string; flash: (text: string) => void }) {
  const { items, loading, reload } = useEducation(trackId);
  const [creating, setCreating] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaterialItem | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api.del(`/admin/materials/${id}`);
      flash('Статья удалена');
      reload();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось удалить статью');
    }
  }

  return (
    <div style={{ margin: '10px 0 20px 20px', paddingLeft: 16, borderLeft: '2px solid var(--ts-line)' }}>
      {loading && <div className="ts-center-note">Загрузка...</div>}
      {!loading &&
        items.map((m) =>
          editId === m.id ? (
            <MaterialFormRow
              key={m.id}
              trackId={trackId}
              material={m}
              onDone={() => setEditId(null)}
              onSaved={reload}
              flash={flash}
            />
          ) : (
            <div className="ts-request-row" key={m.id}>
              <span className="ts-request-title">{m.title}</span>
              <span className="desc">{m.meta}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="ts-btn-outline small" onClick={() => setEditId(m.id)}>
                  Редактировать
                </button>
                <button className="ts-btn-outline small danger" onClick={() => setDeleteTarget(m)}>
                  Удалить
                </button>
              </div>
            </div>
          )
        )}
      {!loading && items.length === 0 && <div className="ts-center-note">Статей нет</div>}

      {creating ? (
        <MaterialFormRow
          trackId={trackId}
          onDone={() => setCreating(false)}
          onSaved={reload}
          flash={flash}
        />
      ) : (
        <button className="ts-btn-outline small" style={{ marginTop: 14 }} onClick={() => setCreating(true)}>
          Добавить статью
        </button>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить статью?"
          message={`«${deleteTarget.title}» будет удалена без возможности восстановления.`}
          confirmLabel="Удалить"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

function MaterialFormRow({
  trackId,
  material,
  onDone,
  onSaved,
  flash
}: {
  trackId: string;
  material?: MaterialItem;
  onDone: () => void;
  onSaved: () => void;
  flash: (text: string) => void;
}) {
  const [title, setTitle] = useState(material?.title ?? '');
  const [meta, setMeta] = useState(material?.meta ?? '');
  const [bodyText, setBodyText] = useState(material ? bodyToText(material.body) : '');
  const [saving, setSaving] = useState(false);

  async function save() {
    const body = textToBody(bodyText);
    if (!title.trim() || !meta.trim() || body.length === 0) {
      flash('Заполните название, метку и текст статьи');
      return;
    }
    setSaving(true);
    try {
      if (material) {
        await api.patch(`/admin/materials/${material.id}`, { title, meta, body });
        flash('Статья обновлена');
      } else {
        await api.post('/admin/materials', { track: trackId, title, meta, body });
        flash('Статья добавлена');
      }
      onSaved();
      onDone();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ts-request-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <div className="ts-form-stack" style={{ maxWidth: 520 }}>
        <input className="ts-input" placeholder="Название статьи" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="ts-input" placeholder="Метка (например «разбор · 8 мин»)" value={meta} onChange={(e) => setMeta(e.target.value)} />
        <textarea
          className="ts-textarea"
          rows={6}
          placeholder="Текст статьи. Разделяйте абзацы пустой строкой."
          value={bodyText}
          onChange={(e) => setBodyText(e.target.value)}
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

function AnalyticsTab() {
  const { analytics } = useAdminAnalytics();
  if (!analytics) return <div className="ts-center-note">Загрузка...</div>;

  const cards = [
    { label: 'Пользователи', value: analytics.usersTotal },
    { label: 'Забанено', value: analytics.bannedTotal },
    { label: 'Мероприятия всего', value: analytics.eventsTotal },
    { label: 'Предстоящие', value: analytics.eventsUpcoming },
    { label: 'Прошедшие', value: analytics.eventsPast },
    { label: 'В избранном', value: analytics.favoritesTotal },
    { label: 'Оценок оставлено', value: analytics.ratingsTotal },
    { label: 'Средняя оценка', value: analytics.ratingsAvg !== null ? analytics.ratingsAvg.toFixed(1) : '—' },
    { label: 'Заявки: на проверке', value: analytics.submissions.pending },
    { label: 'Заявки: одобрено', value: analytics.submissions.approved },
    { label: 'Заявки: отклонено', value: analytics.submissions.rejected }
  ];

  return (
    <div className="ts-admin-stats">
      {cards.map((c) => (
        <div className="ts-card-panel ts-admin-stat" key={c.label}>
          <div className="ts-admin-stat-value">{c.value}</div>
          <div className="desc">{c.label}</div>
        </div>
      ))}
    </div>
  );
}
