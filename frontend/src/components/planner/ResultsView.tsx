import { useEffect, useMemo, useState } from 'react';
import { MONTHS_NOMINATIVE, plural } from '../../data/constants';
import type { Planner } from '../../hooks/usePlanner';
import { dayParts } from '../../lib/calendar';
import { dayLabel, rangeLabel, WEEKDAYS_SHORT, weekdayOf } from '../../lib/habits';
import { PRIORITIES } from '../../lib/planner';
import { minutesLabel, periodDays, periodStart, plannerStats, shiftPeriod, type Period } from '../../lib/plannerStats';
import { trackFeature } from '../../lib/tracking';
import { GoalList } from './GoalList';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'week', label: 'Неделя' },
  { key: 'month', label: 'Месяц' }
];

export function ResultsView({ planner, today }: { planner: Planner; today: string }) {
  const [period, setPeriod] = useState<Period>('week');
  const [start, setStart] = useState(() => periodStart('week', today));
  const days = periodDays(period, start);
  const previousStart = shiftPeriod(period, start, -1);
  const current = periodStart(period, today);

  const { ensure, tasks, marks, focus } = planner;
  useEffect(() => ensure(previousStart), [ensure, previousStart]);
  useEffect(() => trackFeature('planner_stats', period), [period]);

  const { stats, before } = useMemo(() => {
    const all = periodDays(period, start);
    const previous = periodDays(period, previousStart);
    // A period still going on is compared with the same part of the one before.
    const gone = all.filter((d) => d <= today).length;
    return {
      stats: plannerStats(tasks, marks, focus, all, today),
      before: plannerStats(tasks, marks, focus, start === current ? previous.slice(0, Math.max(1, gone)) : previous, today)
    };
  }, [tasks, marks, focus, period, start, previousStart, current, today]);

  const change = stats.done - before.done;
  const ago = period === 'week' ? 'прошлой недели' : 'прошлого месяца';
  const compared =
    start > today
      ? ''
      : change === 0
        ? `столько же, как ${start === current ? `к этому дню ${ago}` : 'в период до этого'}`
        : `на ${Math.abs(change)} ${change > 0 ? 'больше' : 'меньше'}, чем ${start === current ? `к этому дню ${ago}` : 'в период до этого'}`;
  const top = Math.max(1, ...stats.byDay.map((d) => d.count));
  const topPriority = Math.max(1, ...Object.values(stats.byPriority));
  const { year, month } = dayParts(start);

  return (
    <div className="ts-results">
      <div className="ts-habit-days" role="group" aria-label="Период">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={period === p.key ? 'on' : ''}
            aria-pressed={period === p.key}
            onClick={() => {
              setPeriod(p.key);
              setStart(periodStart(p.key, today));
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="ts-calendar-head">
        <h1 className="ts-calendar-title" aria-live="polite">
          {period === 'week' ? rangeLabel(days[0], days[6]) : `${MONTHS_NOMINATIVE[month - 1]} ${year}`}
        </h1>
        <button className="ts-calendar-arrow" aria-label="Предыдущий период" onClick={() => setStart(previousStart)}>
          ‹
        </button>
        <button className="ts-calendar-arrow" aria-label="Следующий период" onClick={() => setStart(shiftPeriod(period, start, 1))}>
          ›
        </button>
      </div>

      <div className="ts-results-goals">
        <div className="ts-planner-block-head">
          <h2>{period === 'week' ? 'Цели недели' : 'Цели месяца'}</h2>
        </div>
        <GoalList key={start + period} planner={planner} period={period} start={start} canAdd={start >= current} />
      </div>

      {start <= today && (
        <>
          <dl className="ts-results-tiles">
            <div>
              <dt>Выполнено</dt>
              <dd>{stats.done}</dd>
              <span>{compared}</span>
            </div>
            <div>
              <dt>В срок</dt>
              <dd>{stats.onTime === null ? '–' : `${stats.onTime}%`}</dd>
              <span>{stats.onTime === null ? 'ещё нечего считать' : 'из задач, чей срок уже наступил'}</span>
            </div>
            <div>
              <dt>Лучший день</dt>
              <dd>{stats.best ? dayLabel(stats.best.day) : '–'}</dd>
              <span>{stats.best ? plural(stats.best.count, 'задача', 'задачи', 'задач') : 'ещё впереди'}</span>
            </div>
            <div>
              <dt>В фокусе</dt>
              <dd>{minutesLabel(stats.minutes)}</dd>
              <span>по таймеру помодоро</span>
            </div>
          </dl>

          <h2>Выполнено по дням</h2>
          <ul className={`ts-bars ${period}`}>
            {stats.byDay.map(({ day, count }, i) => {
              const label = `${WEEKDAYS_SHORT[weekdayOf(day) - 1]}, ${dayLabel(day)}: ${plural(count, 'задача', 'задачи', 'задач')}`;
              // In a month every number would not fit; the rest is in the hint.
              const showDate = period === 'week' || i === 0 || (i + 1) % 5 === 0;
              return (
                <li key={day} tabIndex={0} aria-label={label} className={day > today ? 'future' : ''}>
                  <span className="value">{period === 'week' && count > 0 ? count : ''}</span>
                  <span className="track">
                    <span className="bar" style={{ height: `${(count / top) * 100}%` }} />
                  </span>
                  <span className="label">
                    {period === 'week' && <>{WEEKDAYS_SHORT[i]} </>}
                    {showDate && dayParts(day).date}
                  </span>
                  <span className="tip" aria-hidden="true">
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>

          <h2>По приоритету</h2>
          <ul className="ts-hbars">
            {PRIORITIES.map((p) => (
              <li key={p.key}>
                <span>{p.label}</span>
                <span className="track">
                  <span className="bar" style={{ width: `${(stats.byPriority[p.key] / topPriority) * 100}%` }} />
                </span>
                <span className="value">{stats.byPriority[p.key]}</span>
              </li>
            ))}
          </ul>
          {before.done === 0 && stats.done === 0 && (
            <p className="ts-planner-empty">
              Отмечайте выполненное, и здесь появятся итоги.
            </p>
          )}
        </>
      )}
    </div>
  );
}
