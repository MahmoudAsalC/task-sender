import { err, ok, type Result } from '../../../core/error/result.ts';
import { compareClockTime } from '../../../core/utils/clock-time.ts';
import { dayFromDate, scheduleDays, type ScheduleDay } from '../../../core/utils/schedule-day.ts';
import { latestPerGroup, type HistoryEntry } from '../../history/domain/history.ts';
import { groupKey, groupsFor, type Group, type ParsedSchedule } from './group.ts';

export interface GroupOverview {
  readonly group: Group;
  readonly lastSent: HistoryEntry | null;
}

export interface DayGroups {
  readonly day: ScheduleDay;
  /** The day's groups, by time. Empty on a day without classes. */
  readonly groups: readonly GroupOverview[];
}

export interface MyGroups {
  readonly today: ScheduleDay;
  /** Every day of the teaching week in Fri → Thu order, for the day picker. */
  readonly days: readonly DayGroups[];
}

export const isEmptyMyGroups = (g: MyGroups): boolean => g.days.every((d) => d.groups.length === 0);

/** The groups of one day. */
export const groupsOn = (g: MyGroups, day: ScheduleDay): readonly GroupOverview[] =>
  g.days.find((d) => d.day === day)?.groups ?? [];

/** The selected instructor's groups with their last sent task. */
export function buildMyGroups(
  schedule: ParsedSchedule,
  instructor: string | null,
  history: readonly HistoryEntry[],
  now: Date,
): Result<MyGroups> {
  if (instructor === null) return err('validation', 'Pick your name in Settings.');
  const groups = groupsFor(schedule, instructor);
  if (groups === null) {
    return err('validation', `"${instructor}" is not in the current schedule. Pick your name again.`);
  }
  const latest = latestPerGroup(history);
  const byDay = new Map<ScheduleDay, GroupOverview[]>();
  for (const group of groups) {
    const list = byDay.get(group.day) ?? [];
    list.push({ group, lastSent: latest.get(groupKey(group)) ?? null });
    byDay.set(group.day, list);
  }
  for (const list of byDay.values()) list.sort((a, b) => compareClockTime(a.group.time, b.group.time));

  return ok({
    today: dayFromDate(now),
    days: scheduleDays.map((day) => ({ day, groups: byDay.get(day) ?? [] })),
  });
}

export interface SessionNote {
  /** Null when the cell has no note. */
  readonly text: string | null;
  /** When the copy on this phone was made; null for a note just read from the sheet. */
  readonly savedAt: Date | null;
}

/** The note of a group from the current sheet, or from the saved copy when that failed. */
export function sessionNote(
  current: Result<{ readonly data: ParsedSchedule }>,
  saved: { readonly data: ParsedSchedule; readonly generatedAt: Date } | null,
  instructor: string | null,
  key: string,
): Result<SessionNote> {
  if (current.ok) {
    const group = findGroup(current.value.data, instructor, key);
    if (group === null) return err('validation', 'This group is no longer in your schedule.');
    return ok({ text: group.note ?? null, savedAt: null });
  }
  const text = saved && findGroup(saved.data, instructor, key)?.note;
  return text ? ok({ text, savedAt: saved.generatedAt }) : current;
}

/** Finds a group of the instructor by its key. */
export function findGroup(
  schedule: ParsedSchedule,
  instructor: string | null,
  key: string,
): Group | null {
  if (instructor === null) return null;
  return groupsFor(schedule, instructor)?.find((g) => groupKey(g) === key) ?? null;
}
