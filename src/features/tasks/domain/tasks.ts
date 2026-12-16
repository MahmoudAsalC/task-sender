import { withoutPdfExtension } from '../../../core/utils/file-names.ts';

/** A file published with the app. `url` is relative to the app root. */
export interface TaskAsset {
  readonly name: string;
  readonly url: string;
  readonly size: number;
}

/** A session PDF plus the files sent after it (e.g. the task video). */
export interface Session extends TaskAsset {
  readonly attachments: readonly TaskAsset[];
}

export interface Level {
  readonly name: string;
  readonly sessions: readonly Session[];
}

export interface Course {
  readonly name: string;
  readonly levels: readonly Level[];
}

export interface TaskCatalog {
  readonly name: string;
  readonly generatedAt: Date;
  readonly courses: readonly Course[];
}

/** A chosen session: course / level / session.pdf. */
export interface TaskFile {
  readonly course: string;
  readonly level: string;
  readonly session: Session;
}

/** "Course/Level/Session 3.pdf" — the identity stored in history. */
export const relativePath = (t: TaskFile): string => `${t.course}/${t.level}/${t.session.name}`;

/** File name without ".pdf", e.g. "Session 3". */
export const sessionName = (t: TaskFile): string => withoutPdfExtension(t.session.name);

/** Finds a task by its relative path. */
export function findTask(catalog: TaskCatalog, path: string): TaskFile | null {
  for (const course of catalog.courses) {
    for (const level of course.levels) {
      for (const session of level.sessions) {
        const task = { course: course.name, level: level.name, session };
        if (relativePath(task) === path) return task;
      }
    }
  }
  return null;
}
