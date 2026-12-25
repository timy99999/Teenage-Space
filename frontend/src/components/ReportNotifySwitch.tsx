import { useEffect, useState } from 'react';
import { useUI } from '../contexts/UIContext';
import { api } from '../lib/api';

/** Shape of GET /api/admin/checks/notify. */
interface NotifyStatus {
  on: boolean;
  /** Where a notification can reach this admin. */
  push: boolean;
  telegram: boolean;
}

/** An admin's own switch for notifications about reports from visitors. */
export function ReportNotifySwitch() {
  const { flash } = useUI();
  const [status, setStatus] = useState<NotifyStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<NotifyStatus>('/admin/checks/notify', { noCache: true }).then(setStatus).catch(() => {});
  }, []);

  if (!status) return null;
  const { on, push, telegram } = status;
  const where = [push && 'push-уведомлением', telegram && 'в Telegram от Барса'].filter(Boolean).join(' и ');

  async function toggle() {
    setBusy(true);
    try {
      await api.put('/admin/checks/notify', { on: !on });
      setStatus({ ...status!, on: !on });
    } catch {
      flash('Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ts-settings-row ts-bars-card-auto ts-report-notify">
      <span className="label">
        <span id="report-notify">Уведомлять меня о новых сообщениях</span>
        <span className="ts-interest-notify-hint" id="report-notify-hint">
          {where
            ? `Приходит ${where}. С 22:00 до 9:00 не беспокоим`
            : 'Пока некуда отправлять: включите уведомления или подключите Барса в профиле'}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="report-notify"
        aria-describedby="report-notify-hint"
        className={`ts-switch${on ? ' on' : ''}`}
        disabled={busy}
        onClick={toggle}
      >
        <span className="ts-switch-knob" />
      </button>
    </div>
  );
}
