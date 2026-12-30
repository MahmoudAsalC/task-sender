import { clockLabel } from '../../../core/utils/clock-time.ts';
import { longDate } from '../../../core/utils/date-labels.ts';
import { dayLabel, nearestOccurrence } from '../../../core/utils/schedule-day.ts';
import { isMakeup, type Group } from '../../schedule/domain/group.ts';
import { sessionName, type TaskFile } from '../../tasks/domain/tasks.ts';

/** Values substituted into the caption template. */
export interface CaptionValues {
  readonly course: string;
  readonly day: string;
  readonly time: string;
  readonly date: string;
  readonly level: string;
  readonly session: string;
}

export const defaultCaptionTemplate = '📘 {course}\n🗓 {day} – {time}\nTask: {session}';

export const captionPlaceholders = [
  '{course}',
  '{day}',
  '{time}',
  '{date}',
  '{level}',
  '{session}',
] as const;

/**
 * `{date}` is the group's weekday occurrence nearest to `now` (today if it
 * is that day), formatted like "Fri 4 Dec 2026". A make-up class has no
 * course of its own, so `{course}` adds the task's: "Python – تعويض".
 */
export const captionValues = (group: Group, task: TaskFile, now: Date): CaptionValues => ({
  course: isMakeup(group) ? `${task.course} – ${group.course}` : group.course,
  day: dayLabel(group.day),
  time: clockLabel(group.time),
  date: longDate(nearestOccurrence(group.day, now)),
  level: task.level,
  session: sessionName(task),
});

/** Sample values for the template preview in Settings. */
export const sampleCaptionValues: CaptionValues = {
  course: 'Python',
  day: 'Friday',
  time: '10:00 AM',
  date: 'Fri 4 Dec 2026',
  level: 'L1',
  session: 'Session 3',
};

/**
 * Replaces known placeholders; unknown `{tokens}` are left untouched.
 * `{sessionFileName}` is accepted as an alias of `{session}`.
 */
export function renderCaption(template: string, v: CaptionValues): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    switch (name) {
      case 'course':
        return v.course;
      case 'day':
        return v.day;
      case 'time':
        return v.time;
      case 'date':
        return v.date;
      case 'level':
        return v.level;
      case 'session':
      case 'sessionFileName':
        return v.session;
      default:
        return whole;
    }
  });
}
