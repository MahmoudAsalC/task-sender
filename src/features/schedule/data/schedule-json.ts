import { contentVersion, type ScheduleJson } from '../../../core/content/content-format.ts';
import type { ParsedSchedule } from '../domain/group.ts';

/** The stored form of a schedule: published by the build, saved by the app. */
export function toScheduleJson(schedule: ParsedSchedule, generatedAt: Date): ScheduleJson {
  return {
    version: contentVersion,
    generatedAt: generatedAt.toISOString(),
    instructors: [...schedule].map(([name, groups]) => ({
      name,
      groups: groups.map((g) => ({
        day: g.day,
        hour: g.time.hour,
        minute: g.time.minute,
        course: g.course,
        rawCell: g.rawCell,
      })),
    })),
  };
}
