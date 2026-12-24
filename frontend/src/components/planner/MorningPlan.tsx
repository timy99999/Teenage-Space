import { useState } from 'react';
import { useUI } from '../../contexts/UIContext';
import type { Planner } from '../../hooks/usePlanner';
import { trackFeature } from '../../lib/tracking';

const DEFAULT_TIME = '08:00';

/** «Утренний план»: off until the person turns it on; goes where the task reminders go. */
export function MorningPlan({ planner }: { planner: Planner }) {
  const { flash } = useUI();
  const [busy, setBusy] = useState(false);
  const settings = planner.data!.settings;
  const on = settings.morningTime !== null;
  const [time, setTime] = useState(settings.morningTime ?? DEFAULT_TIME);

  const save = async (morningTime: string | null) => {
    setBusy(true);
    try {
      await planner.saveSettings({ ...settings, morningTime });
      if (on !== (morningTime !== null)) trackFeature('planner_morning', morningTime ? 'on' : 'off');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ts-settings-row ts-bars-card-auto ts-morning">
      <span className="label">
        <span id="morning-plan">Присылать утренний план</span>
        <span className="ts-interest-notify-hint" id="morning-plan-hint">
          {on && !settings.remindBot && !settings.remindPush
            ? 'Выберите выше, куда присылать: сейчас план не придёт'
            : 'Список задач на день. Если задач нет, ничего не придёт'}
        </span>
      </span>
      {on && (
        <input
          type="time"
          className="ts-input"
          aria-label="Время утреннего плана по Бишкеку"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={() => {
            if (!time) setTime(settings.morningTime ?? DEFAULT_TIME);
            else if (time !== settings.morningTime) save(time);
          }}
        />
      )}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="morning-plan"
        aria-describedby="morning-plan-hint"
        className={`ts-switch${on ? ' on' : ''}`}
        disabled={busy}
        onClick={() => save(on ? null : time || DEFAULT_TIME)}
      >
        <span className="ts-switch-knob" />
      </button>
    </div>
  );
}
