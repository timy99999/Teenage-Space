import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { todayInBishkek } from '../lib/deadline';
import { instagramUrl, telegramUrl } from '../lib/eventLinks';
import { useUI } from '../contexts/UIContext';
import { ConfirmDialog } from './ConfirmDialog';
import { EditEventModal } from './EditEventModal';
import { EventCard } from './EventCard';
import type { EventDraft, EventItem } from '../types';

const noop = () => {};

function isOver(e: EventItem): boolean {
  const last = e.eventDateEnd ?? e.eventDate ?? e.deadlineDate;
  return !!last && last < todayInBishkek();
}

/** Every link the event will have on the site. */
function draftLinks({ event: e }: EventDraft): { label: string; url: string }[] {
  const links = [
    { label: 'Регистрация', url: e.registrationUrl },
    ...e.extraLinks.map((l) => ({ label: l.title || 'Ссылка', url: l.url })),
    { label: 'Telegram', url: e.telegram && telegramUrl(e.telegram) },
    { label: 'Instagram', url: e.instagram && instagramUrl(e.instagram) },
    { label: 'Организатор', url: e.organizerUrl }
  ];
  const seen = new Set<string>();
  return links.filter((l): l is { label: string; url: string } => {
    if (!l.url || seen.has(l.url)) return false;
    seen.add(l.url);
    return true;
  });
}

/** Can go to the site as is: nothing required is empty and it is not over yet. */
function isReady(d: EventDraft): boolean {
  return !d.missing?.length && !isOver(d.event);
}

/** Above the photo: where the event was found and what still has to be filled in. */
function DraftHeader({ draft: d }: { draft: EventDraft }) {
  return (
    <div className="ts-draft-head">
      {d.sourceUrl ? (
        <a className="ts-draft-source" href={d.sourceUrl} target="_blank" rel="noopener noreferrer" title={d.sourceUrl}>
          Источник: {d.sourceUrl.replace(/^https?:\/\/(www\.)?/, '')} ↗
        </a>
      ) : (
        <span className="ts-draft-source">Источник не указан</span>
      )}
      {isOver(d.event) && <div className="ts-draft-note missing">Дата прошла</div>}
      {!!d.missing?.length && (
        <div className="ts-draft-note missing">
          <b>Не хватает:</b> {d.missing.join(', ')}
        </div>
      )}
      {!!d.optional?.length && (
        <div className="ts-draft-note optional">
          <b>Можно дополнить:</b> {d.optional.join(', ')}
        </div>
      )}
      {isReady(d) && !d.optional?.length && <div className="ts-draft-note ready">Всё заполнено</div>}
    </div>
  );
}

export function DraftsManager() {
  const { flash } = useUI();
  const [drafts, setDrafts] = useState<EventDraft[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EventDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventDraft | null>(null);

  const [confirmAll, setConfirmAll] = useState(false);
  /** How many drafts "publish all" has gone through; null when it is not running. */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const reload = useCallback(async () => {
    try {
      setDrafts(await api.get<EventDraft[]>('/admin/drafts', { noCache: true }));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function run(id: string, action: () => Promise<unknown>, done: string) {
    setBusyId(id);
    try {
      await action();
      flash(done);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Не удалось выполнить');
    } finally {
      await reload();
      setBusyId(null);
    }
  }

  /** One by one, so a draft that fails does not stop the rest. */
  async function publishAll(list: EventDraft[]) {
    const failed: string[] = [];
    for (const [i, d] of list.entries()) {
      setProgress({ done: i, total: list.length });
      try {
        await api.post(`/admin/drafts/${d.id}/publish`);
      } catch {
        failed.push(`«${d.event.title}»`);
      }
    }
    await reload();
    setProgress(null);
    const ok = list.length - failed.length;
    flash(failed.length ? `Опубликовано: ${ok}. Не получилось: ${failed.join(', ')}` : `Опубликовано: ${ok}`);
  }

  if (!drafts) {
    return <div className="ts-center-note">{failed ? 'Не удалось загрузить черновики' : 'Загрузка...'}</div>;
  }

  const ready = drafts.filter(isReady);
  const skipped = drafts.length - ready.length;
  const toCheck = drafts.filter((d) => d.check);

  return (
    <section style={{ marginTop: 20 }}>
      <div className="desc" style={{ marginBottom: 18 }}>
        Найденные мероприятия. На сайте их не видно, пока вы не нажмёте «Опубликовать».
      </div>
      {toCheck.length > 0 && (
        <div className="ts-draft-check">
          <b>Проверьте перед публикацией ({toCheck.length})</b>
          <ul>
            {toCheck.map((d) => (
              <li key={d.id}>
                <button type="button" disabled={!!progress || !!busyId} onClick={() => setEditTarget(d)}>
                  {d.event.title}
                </button>
                : {d.check}
              </li>
            ))}
          </ul>
        </div>
      )}
      {drafts.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <button
            className="ts-btn-outline small"
            disabled={!ready.length || !!progress || !!busyId}
            onClick={() => setConfirmAll(true)}
          >
            {progress ? `Публикую ${progress.done + 1} из ${progress.total}...` : `Опубликовать все черновики (${ready.length})`}
          </button>
          {skipped > 0 && !progress && (
            <span className="desc">Ещё не готовы: {skipped}. Что в них добавить, написано сверху карточки.</span>
          )}
        </div>
      )}
      <div className="ts-card-grid" style={{ padding: 0 }}>
        {drafts.map((d) => {
          const busy = busyId === d.id || !!progress;
          return (
            <EventCard
              key={d.id}
              event={d.event}
              onOpen={() => !busy && setEditTarget(d)}
              isVoteMode={false}
              favActive={false}
              onToggleFav={noop}
              rating={0}
              onRate={noop}
              header={<DraftHeader draft={d} />}
              footer={
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {draftLinks(d).map((l) => (
                      <a
                        key={l.url}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={l.url}
                        className="ts-btn-outline small"
                        style={{ padding: '4px 10px', fontSize: 12.5 }}
                      >
                        {l.label} ↗
                      </a>
                    ))}
                  </div>
                  <button
                    className="ts-btn-outline small"
                    disabled={busy}
                    onClick={() => run(d.id, () => api.post(`/admin/drafts/${d.id}/publish`), 'Мероприятие опубликовано')}
                  >
                    Опубликовать
                  </button>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      className="ts-btn-outline small"
                      style={{ flex: '1 1 auto' }}
                      disabled={busy}
                      onClick={() => setEditTarget(d)}
                    >
                      Редактировать
                    </button>
                    <button
                      className="ts-btn-outline small danger"
                      style={{ flex: '1 1 auto' }}
                      disabled={busy}
                      onClick={() => setDeleteTarget(d)}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              }
            />
          );
        })}
      </div>
      {drafts.length === 0 && <div className="ts-center-note">Черновиков нет</div>}

      {editTarget && (
        <EditEventModal
          event={editTarget.event}
          draft
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            reload();
          }}
        />
      )}

      {confirmAll && (
        <ConfirmDialog
          title="Опубликовать все черновики?"
          message={`На сайте появятся мероприятия: ${ready.length}.${skipped ? ` Останутся в черновиках, потому что не хватает данных или дата прошла: ${skipped}.` : ''}`}
          confirmLabel="Опубликовать"
          onConfirm={() => {
            setConfirmAll(false);
            publishAll(ready);
          }}
          onCancel={() => setConfirmAll(false)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить черновик?"
          message={`«${deleteTarget.event.title}» будет удалён без возможности восстановления.`}
          confirmLabel="Удалить"
          danger
          onConfirm={() => {
            const { id } = deleteTarget;
            setDeleteTarget(null);
            run(id, () => api.del(`/admin/drafts/${id}`), 'Черновик удалён');
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
