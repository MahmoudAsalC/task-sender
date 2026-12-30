import { isPdfFileName, withoutPdfExtension } from '../../../core/utils/file-names.ts';

/** A file published with the app. `url` is relative to the app root. */
export interface TaskAsset {
  readonly name: string;
  readonly url: string;
  readonly size: number;
}

/** A session PDF plus the files sent with it (its summary, the task video). */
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

/** "Session 3 - Task.pdf" → ["Session 3", "Task"]. */
const kindPattern = /^(.*\S)\s+-\s+(Task|Homework|Summary)\.pdf$/i;
/** Send order of the PDFs of one session. */
const kindOrder = ['task', 'homework', 'summary'];

const pdfKind = (fileName: string): string | null => kindPattern.exec(fileName)?.[2] ?? null;

/** Every file of a session, in send order. */
export const sessionFiles = (s: Session): readonly TaskAsset[] => [s, ...s.attachments];

/**
 * Joins the PDFs of one session ("Session 3 - Task.pdf" and "Session 3 -
 * Summary.pdf") so they are picked and sent together. The first one (the
 * task) stays the session's identity, so older history still matches it;
 * the other PDFs and then the videos become its attachments.
 */
export function joinSessionFiles(sessions: readonly Session[]): Session[] {
  const groups = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = (kindPattern.exec(s.name)?.[1] ?? s.name).toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const rank = (s: Session) => kindOrder.indexOf(pdfKind(s.name)?.toLowerCase() ?? '');
  return [...groups.values()].map((group) => {
    const [first, ...others] = [...group].sort((a, b) => rank(a) - rank(b));
    return {
      ...first!,
      attachments: [
        ...others.map(({ name, url, size }) => ({ name, url, size })),
        ...group.flatMap((s) => s.attachments),
      ],
    };
  });
}

/**
 * "Session 3" when the session has several PDFs, otherwise the file name
 * without ".pdf" ("Session 3 - Summary").
 */
export function sessionTitle(s: Session): string {
  const joined = s.attachments.some((a) => isPdfFileName(a.name));
  return (joined ? kindPattern.exec(s.name)?.[1] : undefined) ?? withoutPdfExtension(s.name);
}

/** What the PDFs of a joined session are: "Task + Summary". Null for one PDF. */
export function sessionKinds(s: Session): string | null {
  const kinds = sessionFiles(s).flatMap((f) => pdfKind(f.name) ?? []);
  return kinds.length > 1 ? kinds.join(' + ') : null;
}

/** Name used in captions, e.g. "Session 3". */
export const sessionName = (t: TaskFile): string => sessionTitle(t.session);

/** Name shown in the history: "Session 3 - Task + Summary". */
export function sentName(s: Session): string {
  const kinds = sessionKinds(s);
  return kinds === null ? s.name : `${sessionTitle(s)} - ${kinds}`;
}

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
