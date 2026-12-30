/**
 * Shape of the JSON files published with the app under `content/`. Written
 * by `scripts/build-content.ts`, read by the app's data layer. Bump
 * `contentVersion` on breaking changes.
 */
export const contentVersion = 1;

export const scheduleJsonPath = 'content/schedule.json';
export const tasksJsonPath = 'content/tasks.json';
/** Folder (under `content/`) that holds Course/Level/files. */
export const tasksDir = 'content/tasks';

export interface ScheduleJson {
  readonly version: number;
  readonly generatedAt: string;
  readonly instructors: readonly {
    readonly name: string;
    readonly groups: readonly {
      readonly day: string;
      readonly hour: number;
      readonly minute: number;
      readonly course: string;
      readonly rawCell: string;
      /** Only in the copy saved on a phone, never published. */
      readonly note?: string;
    }[];
  }[];
}

export interface TaskFileJson {
  readonly name: string;
  /** "Course/Level/file.pdf", relative to `content/tasks`, not URL-encoded. */
  readonly path: string;
  readonly size: number;
  /** Short content hash; part of the URL so cached copies stay correct. */
  readonly hash: string;
}

export interface TaskSessionJson extends TaskFileJson {
  /** Files sent with the PDF (the task video). */
  readonly attachments: readonly TaskFileJson[];
}

export interface TasksJson {
  readonly version: number;
  readonly generatedAt: string;
  readonly name: string;
  readonly courses: readonly {
    readonly name: string;
    readonly levels: readonly {
      readonly name: string;
      readonly sessions: readonly TaskSessionJson[];
    }[];
  }[];
}

/** URL of a task file relative to the app root, each segment encoded. */
export const taskFileUrl = (f: Pick<TaskFileJson, 'path' | 'hash'>): string =>
  `${tasksDir}/${f.path.split('/').map(encodeURIComponent).join('/')}?v=${f.hash}`;
