import { useState } from 'react';
import { useUI } from '../contexts/UIContext';
import type { Remind } from '../lib/habits';
import { ReminderChannelHelp } from './ReminderChannelHelp';

interface HabitReminderProps {
  remind: Remind;
  onChange: (remind: Remind) => Promise<void>;
}

const CHANNELS: { key: Exclude<Remind, 'off'>; label: string }[] = [
  { key: 'push', label: 'Уведомление от сайта' },
  { key: 'bot', label: 'Бот Барс в Telegram' }
];

/** «Напоминать заполнить таблицу»: on or off, who reminds, and what is still missing for
 *  the reminder to arrive. */
export function HabitReminder({ remind, onChange }: HabitReminderProps) {
  const { flash } = useUI();
  const [busy, setBusy] = useState(false);
  const on = remind !== 'off';

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не получилось. Попробуйте ещё раз');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ts-habit-remind">
      <div className="ts-settings-row ts-bars-card-auto">
        <span className="label">
          <span id="habit-remind">Напоминать заполнить таблицу</span>
          <span className="ts-interest-notify-hint" id="habit-remind-hint">
            В 21:00 по Бишкеку, только если за сегодня отмечено не всё
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="habit-remind"
          aria-describedby="habit-remind-hint"
          className={`ts-switch${on ? ' on' : ''}`}
          disabled={busy}
          onClick={() => run(() => onChange(on ? 'off' : 'push'))}
        >
          <span className="ts-switch-knob" />
        </button>
      </div>
      {on && (
        <div className="ts-habit-days" role="group" aria-label="Кто напоминает">
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              type="button"
              className={remind === c.key ? 'on' : ''}
              aria-pressed={remind === c.key}
              disabled={busy}
              onClick={() => remind !== c.key && run(() => onChange(c.key))}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {remind !== 'off' && <ReminderChannelHelp key={remind} channel={remind} />}
    </section>
  );
}
