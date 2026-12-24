import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import { WEEKDAYS } from '../../lib/habits';
import type { Lesson } from '../../lib/planner';

const EMPTY: Omit<Lesson, 'id'> = { title: '', weekday: 1, startTime: '08:00', endTime: '08:45', room: '' };

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const plus = (time: string, by: number) => {
  const total = Math.min(minutes(time) + by, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** The class schedule: the same every week, entered by hand. */
export function LessonsDialog({ planner, onClose }: { planner: Planner; onClose: () => void }) {
  const { flash } = useUI();
  const [draft, setDraft] = useState(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const set = (change: Partial<typeof EMPTY>) => setDraft((prev) => ({ ...prev, ...change }));
  const settings = planner.data!.settings;

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return flash('Введите предмет');
    if (!draft.startTime || !draft.endTime || draft.endTime <= draft.startTime) {
      return flash('Урок должен заканчиваться позже, чем начинается');
    }
    attempt(async () => {
      await planner.saveLesson({ ...draft, title: draft.title.trim(), room: draft.room.trim() }, editing ?? undefined);
      // The next lesson of the same day, as long as this one, after a short break.
      const start = plus(draft.endTime, 10);
      const end = plus(start, minutes(draft.endTime) - minutes(draft.startTime));
      setDraft(end > start ? { ...EMPTY, weekday: draft.weekday, startTime: start, endTime: end } : { ...EMPTY, weekday: draft.weekday });
      setEditing(null);
      titleRef.current?.focus();
    });
  };

  return (
    <div className="ts-modal-overlay">
      <div className="ts-task-form" role="dialog" aria-modal="true" aria-label="Расписание уроков">
        <div className="ts-task-form-head">
          <h2>Расписание уроков</h2>
          <button type="button" className="ts-link-remove" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
        </div>
        {planner.lessons.length > 0 && (
          <label className="ts-subtask">
            <input
              type="checkbox"
              checked={settings.lessonsOn}
              disabled={busy}
              onChange={(e) => {
                const lessonsOn = e.target.checked;
                attempt(() => planner.saveSettings({ ...settings, lessonsOn }));
              }}
            />
            <span>Показывать в планировщике</span>
          </label>
        )}

        <form className="ts-lesson-form" onSubmit={submit}>
          <label>
            <span className="ts-field-label">Предмет</span>
            <input ref={titleRef} className="ts-input" value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <div className="ts-task-form-pair">
            <label>
              <span className="ts-field-label">День</span>
              <select className="ts-input" value={draft.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="ts-field-label">Кабинет</span>
              <input className="ts-input" value={draft.room} maxLength={40} onChange={(e) => set({ room: e.target.value })} />
            </label>
          </div>
          <div className="ts-lesson-times">
            <label>
              <span className="ts-field-label">Начало</span>
              <input type="time" className="ts-input" value={draft.startTime} onChange={(e) => set({ startTime: e.target.value })} />
            </label>
            <label>
              <span className="ts-field-label">Конец</span>
              <input type="time" className="ts-input" value={draft.endTime} onChange={(e) => set({ endTime: e.target.value })} />
            </label>
          </div>
          <div className="ts-own-form-actions">
            <button className="ts-btn-outline small" disabled={busy}>
              {editing ? 'Сохранить' : 'Добавить урок'}
            </button>
            {editing && (
              <button
                type="button"
                className="ts-btn-ghost"
                onClick={() => {
                  setEditing(null);
                  setDraft(EMPTY);
                }}
              >
                Отмена
              </button>
            )}
          </div>
        </form>

        {WEEKDAYS.map((name, i) => {
          const lessons = planner.lessons.filter((l) => l.weekday === i + 1);
          return (
            lessons.length > 0 && (
              <section key={name}>
                <h3 className="ts-lesson-day">{name}</h3>
                {lessons.map((lesson) => (
                  <div className="ts-task-line" key={lesson.id}>
                    <button
                      type="button"
                      className="ts-lesson-row"
                      onClick={() => {
                        const { id, ...rest } = lesson;
                        setEditing(id);
                        setDraft(rest);
                        titleRef.current?.focus();
                      }}
                    >
                      <span className="time">
                        {lesson.startTime}–{lesson.endTime}
                      </span>
                      <span>
                        {lesson.title}
                        {lesson.room && ` · ${lesson.room}`}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ts-link-remove"
                      aria-label={`Удалить урок: ${lesson.title}`}
                      disabled={busy}
                      onClick={() =>
                        attempt(async () => {
                          await planner.removeLesson(lesson.id);
                          if (editing === lesson.id) {
                            setEditing(null);
                            setDraft(EMPTY);
                          }
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </section>
            )
          );
        })}
      </div>
    </div>
  );
}
