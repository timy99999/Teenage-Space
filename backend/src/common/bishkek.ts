// Kyrgyzstan doesn't observe DST, so a fixed UTC+6 offset is used instead of an IANA
// timezone name — avoids depending on the runtime having full ICU timezone data.
export const BISHKEK_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

export function todayInBishkek(now = Date.now()): string {
  return new Date(now + BISHKEK_UTC_OFFSET_MS).toISOString().slice(0, 10);
}
