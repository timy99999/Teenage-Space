import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { HabitCards } from '../components/HabitCards';
import { HabitStreak } from '../components/HabitStreak';
import { HabitForm } from '../components/HabitForm';
import { HabitReminder } from '../components/HabitReminder';
import { Loader } from '../components/Loader';
import { useUI } from '../contexts/UIContext';
import { useHabits } from '../hooks/useHabits';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { dayParts } from '../lib/calendar';
import {
  addDays,
  cellState,
  dayLabel,
  daysUpTo,
  inRowOrder,
  isDaily,
  markKey,
  MAX_HABITS,
  percent,
  periodStats,
  rangeLabel,
  streak,
  verdict,
  WEEKDAYS_SHORT,
  weekdayOf,
  withColors,
  type CellState,
  type Habit
} from '../lib/habits';

const STATE_LABEL: Record<Exclude<CellState, 'none'>, string> = {
  done: 'выполнено',
  blank: 'не отмечено',
  missed: 'пропущено',
  skipped: 'день пропущен',
  future: 'ещё не наступило'
};
const STATE_SIGN: Partial<Record<CellState, string>> = { done: '✓', missed: '✕' };

const FULL_SPAN = 14;
const NARROW_SPAN = 7;

export function CabinetHabitsPage() {
  const { flash } = useUI();
  const { data, at, error, reload, toggle, setSkip, settle, create, update, remove, setRemind } = useHabits();
  const [form, setForm] = useState<'new' | Habit | null>(null);
  const [removing, setRemoving] = useState<Habit | null>(null);
  const [saving, setSaving] = useState(false);
  /** Last day of the grid; null = the latest one. */
  const [end, setEnd] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const span = useMediaQuery('(max-width: 1080px)') ? NARROW_SPAN : FULL_SPAN;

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

  if (!data || !at) {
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

  const { today } = data;
  const habits = inRowOrder(withColors(data.habits));
  const firstDay = habits.reduce((min, h) => (h.startDay < min ? h.startDay : min), today);
  // The grid ends today, but a tracker younger than the grid starts it with its first day.
  const fullFrom = addDays(firstDay, span - 1);
  const latest = fullFrom > today ? fullFrom : today;
  const last = end && end < latest ? end : latest;
  const days = daysUpTo(last, span);
  const day = selected && days.includes(selected) ? selected : last < today ? last : today;
  const dayOff = at.skips.has(day);
  const markedOnDay = habits.filter((h) => at.marks.has(markKey(h.id, day)));

  const stats = periodStats(habits, days, at);
  const before = percent(periodStats(habits, daysUpTo(addDays(last, -span), span), at));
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
        <p>Маленькие шаги каждый день. До {MAX_HABITS} привычек, серии и понятный результат.</p>
      </div>

      {error && (
        <div className="ts-habit-missing" role="alert">
          <span>Не удалось обновить трекер.</span>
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
          initial={form === 'new' ? undefined : { title: form.title, weekdays: form.weekdays, color: form.color ?? 1 }}
          room={MAX_HABITS - habits.length}
          taken={habits.map((h) => h.color)}
          onSubmit={async (drafts) => {
            if (form === 'new') await create(drafts);
            else await update(form.id, drafts[0]);
            setForm(null);
          }}
          onCancel={() => setForm(null)}
          onRemove={form === 'new' ? undefined : () => setRemoving(form)}
        />
      )}

      <div className="ts-habits-board">
        <div className="ts-habits-bar">
          <div className="ts-habits-period" role="group" aria-label="Период">
            <button
              className="ts-calendar-arrow"
              aria-label="Раньше"
              disabled={days[0] <= firstDay}
              onClick={() => setEnd(addDays(last, -span))}
            >
              ‹
            </button>
            <span aria-live="polite">{rangeLabel(days[0], last)}</span>
            <button
              className="ts-calendar-arrow"
              aria-label="Позже"
              disabled={last >= latest}
              onClick={() => setEnd(addDays(last, span))}
            >
              ›
            </button>
          </div>
          <div className="ts-habits-day">
            <span className="picked" aria-live="polite">
              Выбран день: <b>{day === today ? 'сегодня' : dayLabel(day)}</b>
            </span>
            <label>
              <input type="checkbox" checked={dayOff} onChange={(e) => setSkip(day, e.target.checked)} />
              Пропустить день
            </label>
          </div>
        </div>

        <table className="ts-habits-grid">
          <thead>
            <tr>
              <th scope="col" className="habit">
                Привычка <span>/ серия</span>
              </th>
              {days.map((d) => (
                <th scope="col" key={d}>
                  <button
                    className={`${d === today ? 'today' : ''}${d === day ? ' picked' : ''}`}
                    aria-label={`Выбрать день: ${dayLabel(d)}`}
                    aria-pressed={d === day}
                    disabled={d > today}
                    onClick={() => setSelected(d)}
                  >
                    {WEEKDAYS_SHORT[weekdayOf(d) - 1]}
                    <b>{dayParts(d).date}</b>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {habits.map((h) => (
              <tr key={h.id}>
                <th scope="row" className="habit">
                  <div>
                    <i style={{ background: `var(--ts-habit-${h.color})` }} />
                    <span className="name">
                      {h.title}
                      {!isDaily(h) && <small>{h.weekdays.map((d) => WEEKDAYS_SHORT[d - 1]).join(', ')}</small>}
                    </span>
                    <HabitStreak days={streak(h, at)} />
                    <button className="edit" aria-label={`Изменить привычку «${h.title}»`} onClick={() => setForm(h)}>
                      ⋯
                    </button>
                  </div>
                </th>
                {days.map((d) => {
                  const state = cellState(h, d, at);
                  return (
                    <td key={d}>
                      {state !== 'none' && (
                        <button
                          className={`ts-habit-cell ${state}${at.skips.has(d) ? ' off' : ''}`}
                          aria-label={`${h.title}, ${dayLabel(d)}: ${STATE_LABEL[state]}`}
                          aria-pressed={state === 'done'}
                          disabled={state === 'future'}
                          onClick={() => toggle(h.id, d, state !== 'done')}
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

        <div className="ts-habits-actions">
          <button className="ts-btn-outline small" disabled={saving} onClick={save}>
            Сохранить
          </button>
          {habits.length < MAX_HABITS && (
            <button className="ts-btn-ghost" onClick={() => setForm('new')}>
              + Добавить привычку
            </button>
          )}
          <span className="count">
            {habits.length} из {MAX_HABITS}
          </span>
          <span className="gap" />
          {(last < latest || day !== today) && (
            <button
              className="ts-btn-ghost"
              onClick={() => {
                setEnd(null);
                setSelected(null);
              }}
            >
              К сегодняшнему дню
            </button>
          )}
          <button
            className="ts-btn-outline small danger"
            disabled={!markedOnDay.length}
            onClick={() => markedOnDay.forEach((h) => toggle(h.id, day, false))}
          >
            Очистить день
          </button>
        </div>
        <p className="ts-habits-tip">
          Нажмите на дату, чтобы выбрать день. Если не до привычек, отметьте «Пропустить день»: серия не прервётся.
        </p>
      </div>

      <section className="ts-habits-result">
        <h2>
          Эффективность за {span} дней
          {result !== null && <b>{result}%</b>}
        </h2>
        <div className="ts-habit-chart">
          {stats.byDay.map((value, i) => (
            <div className="col" key={days[i]}>
              <span className="value">{value === null ? '–' : `${value}%`}</span>
              <div className="track">
                <div className="bar" style={{ height: `${value ?? 0}%` }} />
              </div>
              <span className="label">
                {WEEKDAYS_SHORT[weekdayOf(days[i]) - 1]}
                <br />
                {dayParts(days[i]).date}
              </span>
            </div>
          ))}
        </div>
        <p className="words">
          <b>{words.title}</b> {words.text}
        </p>
      </section>

      <HabitCards habits={habits} at={at} onToggle={toggle} />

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
