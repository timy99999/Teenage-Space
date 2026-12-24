import type { CSSProperties } from 'react';
import { MONTHS_NOMINATIVE } from '../data/constants';
import { dayParts } from '../lib/calendar';
import { addDays, cellState, dayLabel, daysUpTo, mondayOf, streak, WEEKDAYS_SHORT, type Habit, type TrackerState } from '../lib/habits';
import { HabitStreak } from './HabitStreak';

const WEEKS = 26;

interface HabitCardsProps {
  habits: Habit[];
  at: TrackerState;
  onToggle: (habitId: string, day: string, on: boolean) => void;
}

/** Half a year of every habit at a glance: a column per week, a square per day. */
export function HabitCards({ habits, at, onToggle }: HabitCardsProps) {
  const { today } = at;
  const days = daysUpTo(addDays(mondayOf(today), 6), WEEKS * 7);
  // A month is named over the week its 1st falls in.
  const months = days.flatMap((day, i) =>
    dayParts(day).date === 1 && day <= today ? [{ column: Math.floor(i / 7) + 1, month: dayParts(day).month }] : []
  );

  return (
    <section className="ts-habit-cards">
      <h2>Полгода по привычкам</h2>
      <div className="list">
        {habits.map((h) => {
          const states = days.map((day) => cellState(h, day, at));
          const now = cellState(h, today, at);
          const done = states.filter((s) => s === 'done').length;
          return (
            <article key={h.id} style={{ '--habit': `var(--ts-habit-${h.color})` } as CSSProperties}>
              <header>
                <h3>{h.title}</h3>
                <HabitStreak days={streak(h, at)} />
                {now !== 'none' && (
                  <button
                    className={now === 'done' ? 'on' : ''}
                    aria-pressed={now === 'done'}
                    aria-label={`${h.title}: выполнено сегодня`}
                    onClick={() => onToggle(h.id, today, now !== 'done')}
                  >
                    {now === 'done' ? '✓' : '+'}
                  </button>
                )}
              </header>
              <div className="year" role="img" aria-label={`Выполнено дней за полгода: ${done}`}>
                <div className="months">
                  {months.map((m) => (
                    // The last weeks have no room to the right of them.
                    <span key={m.column} style={m.column > WEEKS - 2 ? { gridColumn: `${WEEKS - 1} / -1` } : { gridColumn: `${m.column} / span 3` }}>
                      {MONTHS_NOMINATIVE[m.month - 1].slice(0, 3)}
                    </span>
                  ))}
                </div>
                <div className="weekdays">
                  {WEEKDAYS_SHORT.map((w, i) => (
                    <span key={w}>{i % 2 ? '' : w}</span>
                  ))}
                </div>
                <div className="days">
                  {days.map((day, i) => (
                    <i key={day} className={`${states[i]}${day === today ? ' today' : ''}`} title={dayLabel(day)} />
                  ))}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
