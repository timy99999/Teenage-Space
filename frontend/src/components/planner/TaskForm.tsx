import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import { weekdayOf, WEEKDAYS, WEEKDAYS_SHORT } from '../../lib/habits';
import {
  emptyDraft,
  MAX_REMINDERS,
  MAX_SUBTASKS,
  overload,
  PRIORITIES,
  reminderFits,
  reminderPassed,
  repeats,
  type Repeat,
  type Task,
  type TaskDraft,
  type TaskReminder
} from '../../lib/planner';
import { ConfirmDialog } from '../ConfirmDialog';
import { DateField } from '../DateField';
import { PlannerChannels } from './PlannerChannels';

interface TaskFormProps {
  planner: Planner;
  /** Editing this one; creating when null. */
  task: Task | null;
  /** The day it was opened on: prefilled for a new task, the one to skip for a repeating one. */
  day: string | null;
  title?: string;
  onClose: () => void;
}

const REPEATS: { key: Repeat; label: string }[] = [
  { key: 'none', label: 'Не повторять' },
  { key: 'daily', label: 'Каждый день' },
  { key: 'weekly', label: 'По дням недели' },
  { key: 'monthly', label: 'Каждый месяц' }
];
const BEFORE = [
  { minutes: 0, label: 'в момент' },
  { minutes: 10, label: 'за 10 минут до' },
  { minutes: 30, label: 'за 30 минут до' },
  { minutes: 60, label: 'за час до' },
  { minutes: 180, label: 'за 3 часа до' },
  { minutes: 1440, label: 'за сутки до' }
];
const DAYS_BEFORE = [
  { days: 0, label: 'в день' },
  { days: 1, label: 'за день до' },
  { days: 2, label: 'за 2 дня до' },
  { days: 3, label: 'за 3 дня до' },
  { days: 7, label: 'за неделю до' }
];
const ANCHOR = { day: { before: 'начала', in: 'задачи' }, deadline: { before: 'дедлайна', in: 'дедлайна' } };

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const codeOf = (r: TaskReminder) =>
  r.minutesBefore !== undefined ? `${r.anchor}|m|${r.minutesBefore}` : `${r.anchor}|d|${r.daysBefore}`;

function fromCode(code: string, time: string): TaskReminder {
  const [anchor, unit, n] = code.split('|') as ['day' | 'deadline', 'm' | 'd', string];
  return unit === 'm' ? { anchor, minutesBefore: Number(n) } : { anchor, daysBefore: Number(n), time };
}

function reminderOptions(draft: TaskDraft) {
  return (['day', 'deadline'] as const).flatMap((anchor) => {
    const day = anchor === 'day' ? draft.day : draft.deadlineDay;
    const time = anchor === 'day' ? draft.startTime : draft.deadlineTime;
    return [
      ...(day && time
        ? BEFORE.map((b) => ({ code: `${anchor}|m|${b.minutes}`, label: capital(`${b.label} ${ANCHOR[anchor].before}`) }))
        : []),
      ...(day
        ? DAYS_BEFORE.map((d) => ({
            code: `${anchor}|d|${d.days}`,
            label: capital(`${d.label} ${ANCHOR[anchor].in}, в указанное время`)
          }))
        : [])
    ];
  });
}

export function TaskForm({ planner, task, day, title = '', onClose }: TaskFormProps) {
  const { flash } = useUI();
  const [draft, setDraft] = useState<TaskDraft>(() => {
    if (!task) return { ...emptyDraft(day), title };
    const { id: _id, doneAt: _doneAt, doneDay: _doneDay, ...rest } = task;
    return rest;
  });
  const [subtask, setSubtask] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (change: Partial<TaskDraft>) => setDraft((prev) => ({ ...prev, ...change }));

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const repeating = repeats(draft);
  /** What is hidden or no longer makes sense is not kept. */
  const shown: TaskDraft = {
    ...draft,
    startTime: draft.day ? draft.startTime : null,
    deadlineDay: repeating ? null : draft.deadlineDay,
    deadlineTime: repeating || !draft.deadlineDay ? null : draft.deadlineTime,
    repeatUntil: repeating ? draft.repeatUntil : null,
    weekdays: draft.repeat === 'weekly' ? draft.weekdays : [],
    subtasks: repeating ? [] : draft.subtasks
  };
  const reminders = draft.reminders.filter((r) => reminderFits(shown, r));
  const options = reminderOptions(shown);

  // The task itself is not counted: it is being moved right now.
  const others = planner.tasks.filter((t) => t.id !== task?.id);
  const today = planner.data?.today ?? '';
  const crowded = [...new Set([shown.day, shown.deadlineDay])].flatMap((d) => {
    const text = d && !repeating && d >= today ? overload(others, planner.marks, d, today) : null;
    return text ? [text] : [];
  });

  const setRepeat = (repeat: Repeat) => {
    const from = draft.day ?? planner.data?.today ?? null;
    set({
      repeat,
      ...(repeat !== 'none' && { day: from }),
      ...(repeat === 'weekly' && !draft.weekdays.length && from && { weekdays: [weekdayOf(from)] })
    });
  };

  const addReminder = () => {
    const first: TaskReminder = shown.startTime
      ? { anchor: 'day', minutesBefore: 30 }
      : shown.day
        ? { anchor: 'day', daysBefore: 0, time: '09:00' }
        : { anchor: 'deadline', daysBefore: 1, time: '18:00' };
    set({ reminders: [...reminders, first] });
  };
  const setReminder = (index: number, value: TaskReminder) =>
    set({ reminders: reminders.map((r, i) => (i === index ? value : r)) });

  const withSubtask = () =>
    subtask.trim() && draft.subtasks.length < MAX_SUBTASKS
      ? [...draft.subtasks, { title: subtask.trim(), done: false }]
      : draft.subtasks;
  const addSubtask = () => {
    set({ subtasks: withSubtask() });
    setSubtask('');
  };

  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await action();
      flash(message);
      onClose();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return flash('Введите название');
    if (reminders.some((r) => r.daysBefore !== undefined && !r.time)) return flash('Укажите время напоминания');
    run(
      () =>
        planner.save(
          {
            ...shown,
            title: draft.title.trim(),
            notes: draft.notes.trim(),
            // Typed but not added with «+»: still meant to be there.
            subtasks: repeating ? [] : withSubtask(),
            reminders
          },
          task?.id
        ),
      task ? 'Изменения сохранены' : 'Задача добавлена'
    );
  };

  return (
    <div className="ts-modal-overlay">
      <form className="ts-task-form" role="dialog" aria-modal="true" aria-label={task ? 'Задача' : 'Новая задача'} onSubmit={submit}>
        <div className="ts-task-form-head">
          <h2>{task ? 'Задача' : 'Новая задача'}</h2>
          <button type="button" className="ts-link-remove" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
        </div>

        <label>
          <span className="ts-field-label">Название</span>
          <input className="ts-input" value={draft.title} maxLength={120} autoFocus={!task} onChange={(e) => set({ title: e.target.value })} />
        </label>

        <div className="ts-task-form-pair">
          <div>
            <div className="ts-field-label">{repeating ? 'Начиная с' : 'Когда сделать'}</div>
            <DateField value={draft.day ?? ''} onChange={(v) => set({ day: v || null })} />
          </div>
          <label>
            <span className="ts-field-label">Время</span>
            <input
              type="time"
              className="ts-input"
              value={shown.startTime ?? ''}
              disabled={!draft.day}
              onChange={(e) => set({ startTime: e.target.value || null })}
            />
          </label>
        </div>

        {!repeating && (
          <div className="ts-task-form-pair">
            <div>
              <div className="ts-field-label">Дедлайн</div>
              <DateField value={draft.deadlineDay ?? ''} onChange={(v) => set({ deadlineDay: v || null })} />
            </div>
            <label>
              <span className="ts-field-label">Время дедлайна</span>
              <input
                type="time"
                className="ts-input"
                value={shown.deadlineTime ?? ''}
                disabled={!draft.deadlineDay}
                onChange={(e) => set({ deadlineTime: e.target.value || null })}
              />
            </label>
          </div>
        )}

        {crowded.length > 0 && <p className="ts-planner-warning">Этот день уже занят: {crowded.join(', ')}.</p>}

        <div>
          <div className="ts-field-label">Приоритет</div>
          <div className="ts-habit-days" role="group" aria-label="Приоритет">
            {PRIORITIES.map((p) => (
              <button
                key={p.key}
                type="button"
                className={draft.priority === p.key ? 'on' : ''}
                aria-pressed={draft.priority === p.key}
                onClick={() => set({ priority: p.key })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label>
            <span className="ts-field-label">Повтор</span>
            <select className="ts-input" value={draft.repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
              {REPEATS.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {draft.repeat === 'weekly' && (
            <div className="ts-habit-days ts-task-form-more" role="group" aria-label="Дни недели">
              {WEEKDAYS_SHORT.map((label, i) => {
                const on = draft.weekdays.includes(i + 1);
                return (
                  <button
                    key={label}
                    type="button"
                    className={on ? 'on' : ''}
                    aria-pressed={on}
                    aria-label={WEEKDAYS[i]}
                    onClick={() =>
                      set({ weekdays: on ? draft.weekdays.filter((d) => d !== i + 1) : [...draft.weekdays, i + 1].sort() })
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          {repeating && (
            <div className="ts-task-form-more">
              <div className="ts-field-label">Повторять до (необязательно)</div>
              <DateField value={draft.repeatUntil ?? ''} onChange={(v) => set({ repeatUntil: v || null })} />
            </div>
          )}
        </div>

        <div>
          <div className="ts-field-label">Напоминания</div>
          {reminders.map((r, i) => (
            <div className="ts-task-line" key={i}>
              <select
                className="ts-input"
                aria-label={`Напоминание ${i + 1}`}
                value={codeOf(r)}
                onChange={(e) => setReminder(i, fromCode(e.target.value, r.time ?? '09:00'))}
              >
                {options.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </select>
              {r.daysBefore !== undefined && (
                <input
                  type="time"
                  className="ts-input"
                  aria-label="Время напоминания"
                  value={r.time}
                  onChange={(e) => setReminder(i, { ...r, time: e.target.value })}
                />
              )}
              <button
                type="button"
                className="ts-link-remove"
                aria-label="Убрать напоминание"
                onClick={() => set({ reminders: reminders.filter((_, j) => j !== i) })}
              >
                ×
              </button>
              {reminderPassed(shown, r) && <span className="hint">Это время уже прошло, напоминание не придёт</span>}
            </div>
          ))}
          {options.length === 0 ? (
            <p className="ts-task-hint">Чтобы добавить напоминание, выберите день или дедлайн.</p>
          ) : (
            reminders.length < MAX_REMINDERS && (
              <button type="button" className="ts-btn-ghost" onClick={addReminder}>
                + Напоминание
              </button>
            )
          )}
          {reminders.length > 0 && (
            <div className="ts-task-form-more">
              <p className="ts-task-hint">Куда напоминать (для всех задач). Название задачи будет видно в сообщении.</p>
              <PlannerChannels planner={planner} />
            </div>
          )}
        </div>

        {!repeating && (
          <div>
            <div className="ts-field-label">Подзадачи</div>
            {draft.subtasks.map((s, i) => (
              <div className="ts-task-line" key={i}>
                <label className={`ts-subtask${s.done ? ' done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={s.done}
                    onChange={(e) =>
                      set({ subtasks: draft.subtasks.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) })
                    }
                  />
                  <span>{s.title}</span>
                </label>
                <button
                  type="button"
                  className="ts-link-remove"
                  aria-label={`Убрать подзадачу: ${s.title}`}
                  onClick={() => set({ subtasks: draft.subtasks.filter((_, j) => j !== i) })}
                >
                  ×
                </button>
              </div>
            ))}
            {draft.subtasks.length < MAX_SUBTASKS && (
              <div className="ts-task-line">
                <input
                  className="ts-input"
                  placeholder="Новая подзадача"
                  aria-label="Новая подзадача"
                  value={subtask}
                  maxLength={120}
                  onChange={(e) => setSubtask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault(); // would submit the whole form
                    addSubtask();
                  }}
                />
                <button type="button" className="ts-link-remove" aria-label="Добавить подзадачу" onClick={addSubtask}>
                  +
                </button>
              </div>
            )}
          </div>
        )}

        <label>
          <span className="ts-field-label">Заметка</span>
          <textarea className="ts-textarea" rows={3} value={draft.notes} maxLength={2000} onChange={(e) => set({ notes: e.target.value })} />
        </label>

        <div className="ts-own-form-actions">
          <button className="ts-btn-outline small" disabled={busy}>
            {task ? 'Сохранить' : 'Добавить'}
          </button>
          <button type="button" className="ts-btn-ghost" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          {task && repeats(task) && day && (
            <button
              type="button"
              className="ts-btn-ghost"
              disabled={busy}
              onClick={() => {
                planner.skip(task, day);
                onClose();
              }}
            >
              Пропустить этот день
            </button>
          )}
          {task && (
            <button type="button" className="ts-btn-outline small danger ts-task-delete" disabled={busy} onClick={() => setRemoving(true)}>
              Удалить
            </button>
          )}
        </div>
      </form>
      {removing && task && (
        <ConfirmDialog
          title="Удалить задачу?"
          message={repeats(task) ? `«${task.title}» исчезнет со всех дней вместе с отметками.` : `«${task.title}» исчезнет из планировщика и календаря.`}
          confirmLabel="Удалить"
          danger
          onConfirm={() => {
            setRemoving(false);
            run(() => planner.remove(task.id), 'Задача удалена');
          }}
          onCancel={() => setRemoving(false)}
        />
      )}
    </div>
  );
}
