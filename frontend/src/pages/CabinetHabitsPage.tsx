import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { HabitForm } from '../components/HabitForm';
import { HabitReminder } from '../components/HabitReminder';
import { Loader } from '../components/Loader';
import { useUI } from '../contexts/UIContext';
import { useHabits } from '../hooks/useHabits';
import {
  addDays,
  cellState,
  dayLabel,
  inColumnOrder,
  isDaily,
  MAX_HABITS,
  mondayOf,
  percent,
  verdict,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  weekLabel,
  weekOf,
  weekStats,
  type CellState,
  type Habit
} from '../lib/habits';

const STATE_LABEL: Record<Exclude<CellState, 'none'>, string> = {
  done: 'выполнено',
  blank: 'не отмечено',
  missed: 'пропущено',
  future: 'ещё не наступило'
};
const STATE_SIGN: Partial<Record<CellState, string>> = { done: '✓', missed: '✕' };

export function CabinetHabitsPage() {
  const { flash } = useUI();
  const { data, marks, error, load, reload, toggle, settle, create, update, remove, setRemind } = useHabits();
  const [form, setForm] = useState<'new' | Habit | null>(null);
  const [removing, setRemoving] = useState<Habit | null>(null);
  const [saving, setSaving] = useState(false);

  // Leaving saves by itself: to another page, by closing the tab or by switching away.
  const leave = useRef<() => void>(() => {});
  leave.current = () => {
    const yesterday = data && addDays(data.today, -1);
    // Nothing new to turn red: no habit has a finished day since the last save.
    if (!data || !yesterday || (data.settledThrough ?? '') >= yesterday) return;
    if (!data.habits.some((h) => h.startDay <= yesterday)) return;
    settle().catch(() => {});
  };
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') leave.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      leave.current();
    };
  }, []);

  if (!data) {
    if (!error) return <Loader />;
    return (
      <div className="ts-cabinet-note" role="alert">
        Не удалось загрузить трекер привычек.{' '}
        <button className="ts-btn-outline small" onClick={reload}>
          Повторить
        </button>
      </div>
    );
  }

  if (!data.habits.length) {
    return (
      <div className="ts-habits">
        {form === 'new' ? (
          <HabitForm
            title="Какие привычки хотите приобрести?"
            submitLabel="Создать"
            room={MAX_HABITS}
            onSubmit={async (habits) => {
              await create(habits);
              setForm(null);
            }}
            onCancel={() => setForm(null)}
          />
        ) : (
          <div className="ts-habits-start">
            <p>Выберите привычки, отмечайте их каждый день и смотрите, как растёт результат.</p>
            <button className="ts-btn-outline" onClick={() => setForm('new')}>
              Создать трекер привычек
            </button>
          </div>
        )}
      </div>
    );
  }

  const { today, monday } = data;
  const habits = inColumnOrder(data.habits);
  const days = weekOf(monday);
  const thisWeek = mondayOf(today);
  const firstWeek = mondayOf(data.habits.reduce((min, h) => (h.startDay < min ? h.startDay : min), today));
  const stats = weekStats(habits, monday, marks, data);
  const before = percent(weekStats(habits, addDays(monday, -7), marks, data));
  const result = percent(stats);
  const words = verdict(stats, before);

  async function save() {
    setSaving(true);
    try {
      await settle();
      flash('Сохранено');
    } catch {
      flash('Не удалось сохранить. Попробуйте ещё раз');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ts-habits">
      <div className="ts-habits-head">
        <h1>Трекер привычек</h1>
        <div className="ts-habits-week" role="group" aria-label="Неделя">
          <button
            className="ts-calendar-arrow"
            aria-label="Предыдущая неделя"
            disabled={monday <= firstWeek}
            onClick={() => load(addDays(monday, -7))}
          >
            ‹
          </button>
          <span aria-live="polite">{weekLabel(monday)}</span>
          <button
            className="ts-calendar-arrow"
            aria-label="Следующая неделя"
            disabled={monday >= thisWeek}
            onClick={() => load(addDays(monday, 7))}
          >
            ›
          </button>
        </div>
      </div>

      {error && (
        <div className="ts-habit-missing" role="alert">
          <span>Не удалось загрузить неделю.</span>
          <button className="ts-btn-outline small" onClick={reload}>
            Повторить
          </button>
        </div>
      )}

      {form && (
        <HabitForm
          key={form === 'new' ? 'new' : form.id}
          title={form === 'new' ? 'Новые привычки' : 'Изменить привычку'}
          submitLabel={form === 'new' ? 'Добавить' : 'Сохранить'}
          initial={form === 'new' ? undefined : { title: form.title, weekdays: form.weekdays }}
          room={MAX_HABITS - habits.length}
          onSubmit={async (drafts) => {
            if (form === 'new') await create(drafts);
            else await update(form.id, drafts[0]);
            setForm(null);
          }}
          onCancel={() => setForm(null)}
          onRemove={form === 'new' ? undefined : () => setRemoving(form)}
        />
      )}

      <div className="ts-habits-scroll">
        <table className="ts-habits-table">
          <thead>
            <tr>
              <th scope="col" className="weekday">
                <span className="long">День недели</span>
                <span className="short">День</span>
              </th>
              <th scope="col" className="date">
                Дата
              </th>
              {habits.map((h) => (
                <th scope="col" key={h.id}>
                  <button title="Изменить привычку" onClick={() => setForm(h)}>
                    {h.title}
                    {!isDaily(h) && <small>{h.weekdays.map((d) => WEEKDAYS_SHORT[d - 1]).join(', ')}</small>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day, i) => (
              <tr key={day} className={day === today ? 'today' : undefined}>
                <th scope="row" className="weekday">
                  <span className="long">{WEEKDAYS[i]}</span>
                  <span className="short">{WEEKDAYS_SHORT[i]}</span>
                </th>
                <td className="date">{dayLabel(day)}</td>
                {habits.map((h) => {
                  const state = cellState(h, day, marks, data);
                  return (
                    <td key={h.id}>
                      {state !== 'none' && (
                        <button
                          className={`ts-habit-dot ${state}`}
                          aria-label={`${h.title}, ${dayLabel(day)}: ${STATE_LABEL[state]}`}
                          aria-pressed={state === 'done'}
                          disabled={state === 'future'}
                          onClick={() => toggle(h.id, day, state !== 'done')}
                        >
                          <span>{STATE_SIGN[state]}</span>
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ts-habits-actions">
        <button className="ts-btn-outline" disabled={saving} onClick={save}>
          Сохранить
        </button>
        {habits.length < MAX_HABITS && (
          <button className="ts-btn-ghost" onClick={() => setForm('new')}>
            + Добавить привычку
          </button>
        )}
      </div>

      <section className="ts-habits-result">
        <h2>
          Эффективность за неделю
          {result !== null && <b>{result}%</b>}
        </h2>
        <div className="ts-habit-chart">
          {stats.byDay.map((value, i) => (
            <div className="col" key={days[i]}>
              <span className="value">{value === null ? '–' : `${value}%`}</span>
              <div className="track">
                <div className="bar" style={{ height: `${value ?? 0}%` }} />
              </div>
              <span className="label">{WEEKDAYS_SHORT[i]}</span>
            </div>
          ))}
        </div>
        <p className="words">
          <b>{words.title}</b> {words.text}
        </p>
      </section>

      <HabitReminder remind={data.remind} onChange={setRemind} />

      {removing && (
        <ConfirmDialog
          title="Удалить привычку?"
          message={`«${removing.title}» исчезнет вместе со всеми отметками. Вернуть их не получится.`}
          confirmLabel="Удалить"
          danger
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const { id } = removing;
            setRemoving(null);
            remove(id).then(
              () => setForm(null),
              () => flash('Не удалось удалить привычку')
            );
          }}
        />
      )}
    </div>
  );
}
