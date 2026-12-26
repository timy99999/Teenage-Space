import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';
import { CheckEventDialog } from './CheckEventDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { EditEventModal } from './EditEventModal';
import { EventCard } from './EventCard';
import { ReportNotifySwitch } from './ReportNotifySwitch';
import { reportsChanged } from '../hooks/useReportCount';
import type { CheckedEvent, CheckKind, ChecksOverview, EventItem } from '../types';

const noop = () => {};

/** A block of the page: what admins send cards to, plus the reports from visitors. */
type BlockId = CheckKind | 'reports';

const CLOSED_KEY = 'ts-checks-closed';

function readClosed(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** A block that folds by its heading; the choice is remembered in this browser. */
function CheckBlock({ id, title, count, children }: { id: BlockId; title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(() => !readClosed().includes(id));

  function toggle() {
    const others = readClosed().filter((k) => k !== id);
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify(open ? [...others, id] : others));
    } catch {
      // Storage is unavailable: the block still folds, just not remembered.
    }
    setOpen(!open);
  }

  return (
    <div className="ts-check-block">
      <h2 className="ts-check-title">
        <button type="button" aria-expanded={open} aria-controls={`check-block-${id}`} onClick={toggle}>
          <span>
            {title} ({count})
          </span>
          <svg className={open ? 'open' : ''} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h2>
      <div id={`check-block-${id}`} hidden={!open}>
        {open && children}
      </div>
    </div>
  );
}

export function ChecksManager() {
  const { flash } = useUI();
  const { hasPerm, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const canEdit = hasPerm('card_edit');
  const [data, setData] = useState<ChecksOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [editTarget, setEditTarget] = useState<EventItem | null>(null);
  const [checkTarget, setCheckTarget] = useState<EventItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EventItem | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ event: EventItem; block: BlockId } | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await api.get<ChecksOverview>('/admin/checks', { noCache: true }));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      flash(done);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось выполнить');
    } finally {
      await reload();
      setBusy(false);
    }
  }

  if (!data) {
    return <div className="ts-center-note">{failed ? 'Не удалось загрузить проверку' : 'Загрузка...'}</div>;
  }

  const byId = new Map(data.items.map((i) => [i.event.id, i]));
  const pairs = data.pairs.map((ids) => ids.map((id) => byId.get(id)!));
  const sentTo = (kind: CheckKind) => data.items.filter((i) => i.kinds.includes(kind));
  const paired = new Set(data.pairs.flat());
  const sentDuplicates = sentTo('duplicate').filter((i) => !paired.has(i.event.id));
  // What blocks publishing goes first, then what an admin sent, then the optional fields.
  const rank = (i: CheckedEvent) => (i.missing.length ? 0 : i.kinds.includes('missing') ? 1 : 2);
  const incomplete = data.items
    .filter((i) => i.missing.length || i.optional.length || i.kinds.includes('missing'))
    .sort((a, b) => rank(a) - rank(b));
  const misinfo = sentTo('misinfo');
  const badLinks = data.items.filter((i) => i.brokenLinks.length || i.kinds.includes('links'));

  const reported = data.items
    .filter((i) => i.reports.length)
    .sort((a, b) => b.reports[0].createdAt.localeCompare(a.reports[0].createdAt));

  const card = (item: CheckedEvent, kind: BlockId) => {
    const { event, kinds, comment, missing, optional, brokenLinks, reports } = item;
    const sent = kind !== 'reports' && kinds.includes(kind);
    return (
      <EventCard
        key={event.id}
        event={event}
        onOpen={() => navigate(`/opportunities/event/${event.id}`)}
        isVoteMode={false}
        favActive={false}
        onToggleFav={noop}
        rating={0}
        onRate={noop}
        header={
          <div className="ts-draft-head">
            {sent && (
              <div className="ts-draft-note optional">
                <b>Отправил админ{comment ? ':' : ''}</b> {comment}
              </div>
            )}
            {kind === 'reports' &&
              reports.map((r) => (
                <div className="ts-draft-note missing ts-check-link" key={r.id}>
                  <b>{new Date(r.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}:</b>{' '}
                  <span className="ts-check-report">{r.message}</span>
                  <div className="ts-check-author">
                    От:{' '}
                    {r.author && isSuperAdmin ? (
                      <button type="button" onClick={() => navigate(`/users/${r.author!.id}`)}>
                        {r.author.name}
                      </button>
                    ) : (
                      r.author?.name ?? 'имя неизвестно'
                    )}
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(() => api.del(`/admin/checks/reports/${r.id}`).then(reportsChanged), 'Сообщение убрано')}
                    >
                      Разобрано
                    </button>
                  </div>
                </div>
              ))}
            {kind === 'missing' && missing.length > 0 && (
              <div className="ts-draft-note missing">
                <b>Не хватает:</b> {missing.join(', ')}
              </div>
            )}
            {kind === 'missing' && optional.length > 0 && (
              <div className="ts-draft-note optional">
                <b>Можно дополнить:</b> {optional.join(', ')}
              </div>
            )}
            {kind === 'links' &&
              brokenLinks.map((l) => (
                <div className="ts-draft-note missing ts-check-link" key={l.url}>
                  <b>{l.label}:</b> {l.problem}
                  <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>
                    {l.url}
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => api.post('/admin/checks/links/ignore', { url: l.url }), 'Ссылка отмечена рабочей')}
                  >
                    Ссылка работает
                  </button>
                </div>
              ))}
          </div>
        }
        footer={
          <div className="ts-check-actions">
            {canEdit && (
              <button className="ts-btn-outline small" disabled={busy} onClick={() => setEditTarget(event)}>
                Редактировать
              </button>
            )}
            <button className="ts-btn-outline small" disabled={busy} onClick={() => setCheckTarget(event)}>
              На проверку
            </button>
            <button
              className="ts-btn-outline small"
              disabled={busy}
              onClick={() => setReviewTarget({ event, block: kind })}
            >
              Проверено
            </button>
            {canEdit && (
              <button className="ts-btn-outline small danger" disabled={busy} onClick={() => setArchiveTarget(event)}>
                В архив
              </button>
            )}
          </div>
        }
      />
    );
  };

  return (
    <section style={{ marginTop: 20 }}>
      <div className="desc">
        Опубликованные мероприятия. Похожие названия, пустые поля и нерабочие ссылки находятся сами, остальное админы отправляют кнопкой
        «На проверку» в меню карточки.
      </div>

      <CheckBlock id="reports" title="Сообщения пользователей" count={reported.reduce((n, i) => n + i.reports.length, 0)}>
        <ReportNotifySwitch />
        {reported.length ? (
          <div className="ts-card-grid ts-check-grid">{reported.map((i) => card(i, 'reports'))}</div>
        ) : (
          <div className="desc">Сюда попадает то, что пишут по кнопке «Сообщить об ошибке» в карточке. Сейчас сообщений нет</div>
        )}
      </CheckBlock>

      <CheckBlock id="duplicate" title="Совпадения" count={pairs.length + sentDuplicates.length}>
        {pairs.map(([a, b]) => (
          <div className="ts-check-pair" key={`${a.event.id} ${b.event.id}`}>
            <div className="ts-check-pair-head">
              <b>Похожие названия</b>
              <button
                className="ts-btn-outline small"
                disabled={busy}
                onClick={() =>
                  run(() => api.post('/admin/checks/distinct', { a: a.event.id, b: b.event.id }), 'Больше не покажем эту пару')
                }
              >
                Это разные мероприятия
              </button>
            </div>
            <div className="ts-card-grid">
              {[a, b].filter((i) => !i.reviewedWith.includes(i === a ? b.event.id : a.event.id)).map((i) => card(i, 'duplicate'))}
            </div>
          </div>
        ))}
        {sentDuplicates.length > 0 && <div className="ts-card-grid ts-check-grid">{sentDuplicates.map((i) => card(i, 'duplicate'))}</div>}
        {!pairs.length && !sentDuplicates.length && <div className="desc">Совпадений нет</div>}
      </CheckBlock>

      <CheckBlock id="missing" title="Не хватает инфы" count={incomplete.length}>
        {incomplete.length ? (
          <div className="ts-card-grid ts-check-grid">{incomplete.map((i) => card(i, 'missing'))}</div>
        ) : (
          <div className="desc">Всё заполнено</div>
        )}
      </CheckBlock>

      <CheckBlock id="misinfo" title="Дизинфа" count={misinfo.length}>
        {misinfo.length ? (
          <div className="ts-card-grid ts-check-grid">{misinfo.map((i) => card(i, 'misinfo'))}</div>
        ) : (
          <div className="desc">Сюда попадают карточки, которые отправил админ. Сейчас их нет</div>
        )}
      </CheckBlock>

      <CheckBlock id="links" title="Нерабочие ссылки" count={badLinks.length}>
        <div className="ts-check-pair-head">
          <span className="desc">Ссылки проверяются каждую ночь. Telegram и Instagram так проверить нельзя.</span>
          <button
            className="ts-btn-outline small"
            disabled={busy}
            onClick={async () => {
              setCheckingLinks(true);
              await run(() => api.post('/admin/checks/links/run'), 'Ссылки проверены');
              setCheckingLinks(false);
            }}
          >
            {checkingLinks ? 'Проверяю, это займёт до минуты...' : 'Проверить сейчас'}
          </button>
        </div>
        {badLinks.length ? (
          <div className="ts-card-grid ts-check-grid">{badLinks.map((i) => card(i, 'links'))}</div>
        ) : (
          <div className="desc">Нерабочих ссылок нет</div>
        )}
      </CheckBlock>

      {editTarget && <EditEventModal event={editTarget} onClose={() => setEditTarget(null)} onSaved={reload} />}
      {checkTarget && <CheckEventDialog event={checkTarget} onClose={() => setCheckTarget(null)} onSaved={reload} />}
      {reviewTarget && (
        <ConfirmDialog
          title="Отметить проверенным?"
          message={`«${reviewTarget.event.title}» уйдёт из этого блока.${
            reviewTarget.block === 'reports' ? ' Сообщения пользователей об этой карточке удалятся.' : ''
          }`}
          confirmLabel="Проверено"
          onConfirm={() => {
            const { event, block } = reviewTarget;
            setReviewTarget(null);
            run(async () => {
              await api.post(`/admin/checks/${event.id}/reviewed`, { block });
              if (block === 'reports') reportsChanged();
            }, 'Отмечено как проверенное');
          }}
          onCancel={() => setReviewTarget(null)}
        />
      )}
      {archiveTarget && (
        <ConfirmDialog
          title="Перенести в архив?"
          message={`«${archiveTarget.title}» пропадёт с сайта. Вернуть можно на странице «Архив».`}
          confirmLabel="В архив"
          onConfirm={() => {
            const { id } = archiveTarget;
            setArchiveTarget(null);
            run(() => api.post(`/admin/events/${id}/archive`), 'Перенесено в архив');
          }}
          onCancel={() => setArchiveTarget(null)}
        />
      )}
    </section>
  );
}
