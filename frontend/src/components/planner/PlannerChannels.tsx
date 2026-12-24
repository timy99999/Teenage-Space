import { useState } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import type { PlannerSettings } from '../../lib/planner';
import { ReminderChannelHelp } from '../ReminderChannelHelp';

const CHANNELS: { key: keyof PlannerSettings; channel: 'bot' | 'push'; label: string }[] = [
  { key: 'remindBot', channel: 'bot', label: 'Бот Барс в Telegram' },
  { key: 'remindPush', channel: 'push', label: 'Уведомление от сайта' }
];

/** Where reminders about all the tasks go: one way, both or neither. */
export function PlannerChannels({ planner }: { planner: Planner }) {
  const { flash } = useUI();
  const [busy, setBusy] = useState(false);
  const settings = planner.data?.settings;
  if (!settings) return null;

  const toggle = async (key: keyof PlannerSettings) => {
    setBusy(true);
    try {
      await planner.saveSettings({ ...settings, [key]: !settings[key] });
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не получилось. Попробуйте ещё раз');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="ts-habit-days" role="group" aria-label="Куда напоминать">
        {CHANNELS.map((c) => (
          <button
            key={c.key}
            type="button"
            className={settings[c.key] ? 'on' : ''}
            aria-pressed={settings[c.key]}
            disabled={busy}
            onClick={() => toggle(c.key)}
          >
            {settings[c.key] && '✓ '}
            {c.label}
          </button>
        ))}
      </div>
      {CHANNELS.map((c) => settings[c.key] && <ReminderChannelHelp key={c.key} channel={c.channel} />)}
    </>
  );
}
