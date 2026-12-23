import { todayInBishkek } from '../common/bishkek';

export interface EventDates {
  event_date: string | null;
  event_date_end: string | null;
  deadline_date: string | null;
}

/** True once the month of the event's last date (its deadline included) has ended.
 *  Never true for an event without dates. */
export function isMonthOver(e: EventDates, today = todayInBishkek()): boolean {
  const last = [e.event_date, e.event_date_end, e.deadline_date]
    .filter((d): d is string => !!d)
    .sort()
    .pop();
  return !!last && last.slice(0, 7) < today.slice(0, 7);
}
