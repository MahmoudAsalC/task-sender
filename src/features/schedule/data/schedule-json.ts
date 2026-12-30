import { contentVersion, type ScheduleJson } from '../../../core/content/content-format.ts';
import { normalizeName, type ParsedSchedule } from '../domain/group.ts';

/**
 * The stored form of a schedule: published by the build, saved by the app.
 * Notes hold personal data, so they are left out unless `notesFor` names the
 * instructor whose notes to keep. The build must never pass it.
 */
export function toScheduleJson(
  schedule: ParsedSchedule,
  generatedAt: Date,
  notesFor: string | null = null,
): ScheduleJson {
  const keepsNotes = (name: string) => notesFor !== null && normalizeName(name) === normalizeName(notesFor);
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
        ...(g.note !== undefined && keepsNotes(name) ? { note: g.note } : {}),
      })),
    })),
  };
}
