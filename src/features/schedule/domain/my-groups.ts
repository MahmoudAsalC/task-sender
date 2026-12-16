import { err, ok, type Result } from '../../../core/error/result.ts';
import { compareClockTime } from '../../../core/utils/clock-time.ts';
import { dayFromDate, scheduleDays, type ScheduleDay } from '../../../core/utils/schedule-day.ts';
import { latestPerGroup, type HistoryEntry } from '../../history/domain/history.ts';
import { groupKey, groupsFor, type Group, type ParsedSchedule } from './group.ts';

export interface GroupOverview {
  readonly group: Group;
  readonly lastSent: HistoryEntry | null;
}

export interface MyGroups {
  readonly today: ScheduleDay;
  /** Today's groups, by time. */
  readonly todayGroups: readonly GroupOverview[];
  /** The other days in Fri → Thu order, each by time. Days without groups are omitted. */
  readonly otherDays: readonly { readonly day: ScheduleDay; readonly groups: readonly GroupOverview[] }[];
}

export const isEmptyMyGroups = (g: MyGroups): boolean =>
  g.todayGroups.length === 0 && g.otherDays.length === 0;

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

  const today = dayFromDate(now);
  return ok({
    today,
    todayGroups: byDay.get(today) ?? [],
    otherDays: scheduleDays
      .filter((d) => d !== today && byDay.has(d))
      .map((day) => ({ day, groups: byDay.get(day)! })),
  });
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
