import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { deadlineBadge, todayInBishkek } from '../lib/deadline';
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

export function DraftsManager() {
  const { flash } = useUI();
  const [drafts, setDrafts] = useState<EventDraft[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EventDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventDraft | null>(null);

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

  if (!drafts) {
    return <div className="ts-center-note">{failed ? 'Не удалось загрузить черновики' : 'Загрузка...'}</div>;
  }

  return (
    <section style={{ marginTop: 20 }}>
      <div className="desc" style={{ marginBottom: 18 }}>
        Найденные мероприятия. На сайте их не видно, пока вы не нажмёте «Опубликовать».
      </div>
      <div className="ts-card-grid" style={{ padding: 0 }}>
        {drafts.map((d) => {
          const deadline = deadlineBadge(d.event.deadlineDate, { isPast: false });
          const busy = busyId === d.id;
          return (
            <EventCard
              key={d.id}
              event={d.event}
              onOpen={() => setEditTarget(d)}
              isVoteMode={false}
              favActive={false}
              onToggleFav={noop}
              rating={0}
              onRate={noop}
              footer={
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {isOver(d.event) ? (
                      <span className="ts-badge rejected">Дата прошла</span>
                    ) : (
                      deadline && (
                        <span className={`ts-deadline-badge ts-deadline-badge--${deadline.tone}`}>{deadline.text}</span>
                      )
                    )}
                    {d.sourceUrl && (
                      <a href={d.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>
                        Где найдено ↗
                      </a>
                    )}
                  </div>
                  {!!d.missing?.length && (
                    <div style={{ fontSize: 13, lineHeight: 1.4, color: '#d64545' }}>
                      <b>Не хватает:</b> {d.missing.join(', ')}
                    </div>
                  )}
                  {!!d.optional?.length && (
                    <div style={{ fontSize: 13, lineHeight: 1.4 }}>
                      <b>Можно дополнить:</b> {d.optional.join(', ')}
                    </div>
                  )}
                  {d.missing?.length === 0 && (
                    <div style={{ fontSize: 13, lineHeight: 1.4 }}>Всё нужное заполнено</div>
                  )}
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
