/** Days of the teaching week in schedule order (Friday → Thursday). */
export const scheduleDays = [
  'friday',
  'saturday',
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
] as const;

export type ScheduleDay = (typeof scheduleDays)[number];

/** JS `Date.getDay()` value of each day (Sunday = 0). */
const jsWeekday: Record<ScheduleDay, number> = {
  friday: 5,
  saturday: 6,
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
};

export const dayLabel = (day: ScheduleDay): string => day[0]!.toUpperCase() + day.slice(1);

export const dayShortLabel = (day: ScheduleDay): string => dayLabel(day).slice(0, 3);

export const dayFromDate = (date: Date): ScheduleDay =>
  scheduleDays.find((d) => jsWeekday[d] === date.getDay())!;

export const isScheduleDay = (value: string): value is ScheduleDay =>
  (scheduleDays as readonly string[]).includes(value);

const arabic: Record<string, ScheduleDay> = {
  'جمعة': 'friday',
  'سبت': 'saturday',
  'أحد': 'sunday',
  'احد': 'sunday',
  'اثنين': 'monday',
  'إثنين': 'monday',
  'ثلاثاء': 'tuesday',
  'اربعاء': 'wednesday',
  'أربعاء': 'wednesday',
  'خميس': 'thursday',
};

/**
 * Parses loose spellings found in sheets: "FRIDAY", "Thurs", "thu",
 * "Sat.", Arabic names, ... Returns null when the text is not a day.
 */
export function parseScheduleDay(raw: string): ScheduleDay | null {
  const text = raw.trim().toLowerCase().replace(/[.\s]+$/, '');
  if (text === '') return null;
  for (const [name, day] of Object.entries(arabic)) {
    if (text === name || text === `ال${name}`) return day;
  }
  if (text.length < 3 || !/^[a-z]+$/.test(text)) return null;
  return scheduleDays.find((d) => d.startsWith(text)) ?? null;
}

/**
 * The date of the occurrence of this weekday nearest to [now] (today
 * counts; otherwise whichever of the previous / next occurrence is closer —
 * they can never tie since the week has 7 days).
 */
export function nearestOccurrence(day: ScheduleDay, now: Date): Date {
  const forward = (jsWeekday[day] - now.getDay() + 7) % 7;
  const offset = forward <= 3 ? forward : forward - 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
}
