import { BISHKEK_UTC_OFFSET_MS } from './bishkek';

export const QUIET_FROM_HOUR = 22;
export const QUIET_UNTIL_HOUR = 9;

/** Now, or 09:00 Bishkek if it is currently night there. */
export function nextSendTime(now = Date.now()): Date {
  const local = new Date(now + BISHKEK_UTC_OFFSET_MS);
  const hour = local.getUTCHours();
  if (hour >= QUIET_UNTIL_HOUR && hour < QUIET_FROM_HOUR) return new Date(now);
  if (hour >= QUIET_FROM_HOUR) local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(QUIET_UNTIL_HOUR, 0, 0, 0);
  return new Date(local.getTime() - BISHKEK_UTC_OFFSET_MS);
}
