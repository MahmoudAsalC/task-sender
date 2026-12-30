import { clockLabel, type ClockTime } from '../../../core/utils/clock-time.ts';
import {
  dayShortLabel,
  isScheduleDay,
  type ScheduleDay,
} from '../../../core/utils/schedule-day.ts';

/** One class group: a non-empty cell of the instructor's regular grid. */
export interface Group {
  readonly day: ScheduleDay;
  readonly time: ClockTime;
  /** Cleaned course name (levels stripped), e.g. "Python". */
  readonly course: string;
  /** The cell text as written in the sheet, e.g. "Python L1". */
  readonly rawCell: string;
  /**
   * The note on the cell (students, phone numbers). Personal data: only in
   * the instructor's own schedule on their phone, never in published content.
   */
  readonly note?: string;
}

/** "تعويض" / "compensation": a make-up class, whose cell names no course. */
export const makeupPattern = /compensat|تعويض/i;

export const isMakeup = (g: Pick<Group, 'rawCell'>): boolean => makeupPattern.test(g.rawCell);

/** Stable identity used by history: "friday|10:00 AM|Python". */
export const groupKey = (g: Pick<Group, 'day' | 'time' | 'course'>): string =>
  `${g.day}|${clockLabel(g.time)}|${g.course}`;

/** Human label for a stored key: "Python · Fri 10:00 AM". */
export function describeGroupKey(key: string): string {
  const parts = key.split('|');
  if (parts.length < 3) return key;
  const [day, time] = parts as [string, string];
  const course = parts.slice(2).join('|');
  return `${course} · ${isScheduleDay(day) ? dayShortLabel(day) : day} ${time}`;
}

/** Instructor display name → groups of their regular grid. */
export type ParsedSchedule = ReadonlyMap<string, readonly Group[]>;

export const normalizeName = (name: string): string =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Case/whitespace-insensitive lookup. */
export function groupsFor(schedule: ParsedSchedule, instructor: string): readonly Group[] | null {
  const wanted = normalizeName(instructor);
  for (const [name, groups] of schedule) {
    if (normalizeName(name) === wanted) return groups;
  }
  return null;
}
