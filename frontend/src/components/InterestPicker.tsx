import type { Dispatch, SetStateAction } from 'react';
import { INTERESTS } from '../data/constants';

interface InterestPickerProps {
  value: string[];
  onChange: Dispatch<SetStateAction<string[]>>;
  notify: boolean;
  onNotifyChange: (next: boolean) => void;
}

/** Interest pills plus the Telegram opt-in. Shared by the last step of registration
 *  and the "Интересы" page, so both always offer the same thing. */
export function InterestPicker({ value, onChange, notify, onNotifyChange }: InterestPickerProps) {
  const toggle = (key: string) =>
    onChange((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  return (
    <>
      <div className="ts-interest-list" role="group" aria-label="Интересы">
        {INTERESTS.map((i) => {
          const active = value.includes(i.key);
          return (
            <button
              key={i.key}
              type="button"
              className={`ts-interest${active ? ' active' : ''}`}
              aria-pressed={active}
              onClick={() => toggle(i.key)}
            >
              {i.label}
            </button>
          );
        })}
      </div>
      <div className="ts-settings-row ts-interest-notify">
        <span className="label" id="interest-notify-label">
          Присылать подходящие возможности в Telegram
          <span className="ts-interest-notify-hint">Пишет бот Барс — его нужно привязать в аккаунте</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={notify}
          aria-labelledby="interest-notify-label"
          className={`ts-switch${notify ? ' on' : ''}`}
          onClick={() => onNotifyChange(!notify)}
        >
          <span className="ts-switch-knob" />
        </button>
      </div>
    </>
  );
}
