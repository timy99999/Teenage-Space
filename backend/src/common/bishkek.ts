// Kyrgyzstan doesn't observe DST, so a fixed UTC+6 offset is used instead of an IANA
// timezone name — avoids depending on the runtime having full ICU timezone data.
export const BISHKEK_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

export function todayInBishkek(now = Date.now()): string {
  return new Date(now + BISHKEK_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** The moment it is `hour` o'clock in Bishkek on `day` (YYYY-MM-DD). */
export function bishkekTime(day: string, hour: number): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + hour * 60 * 60 * 1000 - BISHKEK_UTC_OFFSET_MS);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
