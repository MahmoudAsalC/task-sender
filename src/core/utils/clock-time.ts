/** A wall-clock time parsed from schedule text. */
export interface ClockTime {
  readonly hour: number; // 0..23
  readonly minute: number; // 0..59
}

export const clockTime = (hour: number, minute: number): ClockTime => ({ hour, minute });

export const minutesOfDay = (t: ClockTime): number => t.hour * 60 + t.minute;

export const compareClockTime = (a: ClockTime, b: ClockTime): number =>
  minutesOfDay(a) - minutesOfDay(b);

/** "10:00 AM", "5:30 PM". */
export function clockLabel(t: ClockTime): string {
  const h12 = t.hour % 12 === 0 ? 12 : t.hour % 12;
  const suffix = t.hour < 12 ? 'AM' : 'PM';
  return `${h12}:${String(t.minute).padStart(2, '0')} ${suffix}`;
}

const pattern = /^\s*(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?\s*m?\.?\b/i;

/**
 * Parses "10:00 AM", "5:30PM", "10 am", "17:30", "10:00:00".
 * Only the start of the text is read, so "10:00 - 12:00" → 10:00.
 * A bare hour without minutes or AM/PM is rejected (too ambiguous).
 */
export function parseClockTime(raw: string): ClockTime | null {
  const m = pattern.exec(raw);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const ampm = m[3]?.toLowerCase();
  if (m[2] === undefined && ampm === undefined) return null;
  if (minute > 59) return null;
  if (ampm !== undefined) {
    if (hour < 1 || hour > 12) return null;
    if (ampm === 'p' && hour !== 12) hour += 12;
    if (ampm === 'a' && hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute };
}

/** Excel stores times as a fraction of a day. */
export function clockTimeFromDayFraction(fraction: number): ClockTime | null {
  if (fraction < 0 || fraction >= 1) return null;
  const total = Math.round(fraction * 24 * 60) % (24 * 60);
  return { hour: Math.floor(total / 60), minute: total % 60 };
}
