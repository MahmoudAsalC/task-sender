import { err, ok, type Result } from '../error/result.ts';
import { clockTime } from '../utils/clock-time.ts';
import { naturalCompare } from '../utils/natural-sort.ts';
import { isScheduleDay } from '../utils/schedule-day.ts';
import type { Group, ParsedSchedule } from '../../features/schedule/domain/group.ts';
import { joinSessionFiles, type Course, type Session, type TaskCatalog } from '../../features/tasks/domain/tasks.ts';
import {
  contentVersion,
  scheduleJsonPath,
  taskFileUrl,
  tasksJsonPath,
  type ScheduleJson,
  type TaskFileJson,
  type TasksJson,
} from './content-format.ts';

/** Header the service worker adds when it answers from its cache (offline). */
export const fromCacheHeader = 'x-task-sender-cache';

export interface Loaded<T> {
  readonly data: T;
  readonly generatedAt: Date;
  /** True when the network failed and a cached copy was used. */
  readonly offline: boolean;
}

export interface LoadedSchedule extends Loaded<ParsedSchedule> {
  readonly instructors: readonly string[];
}

/** Reads the schedule and task list published with the app. */
export class ContentRepository {
  private schedule: Promise<Result<LoadedSchedule>> | null = null;
  private tasks: Promise<Result<Loaded<TaskCatalog>>> | null = null;

  private readonly fetcher: typeof fetch;

  constructor(fetcher: typeof fetch = (...a) => fetch(...a)) {
    this.fetcher = fetcher;
  }

  loadSchedule(force = false): Promise<Result<LoadedSchedule>> {
    if (force || this.schedule === null) {
      this.schedule = this.fetchJson(scheduleJsonPath).then((r) => {
        if (!r.ok) return r;
        const parsed = parseScheduleJson(r.value.json);
        return parsed.ok ? ok({ ...parsed.value, offline: r.value.offline }) : parsed;
      });
    }
    return this.schedule;
  }

  loadTasks(force = false): Promise<Result<Loaded<TaskCatalog>>> {
    if (force || this.tasks === null) {
      this.tasks = this.fetchJson(tasksJsonPath).then((r) => {
        if (!r.ok) return r;
        const parsed = parseTasksJson(r.value.json);
        return parsed.ok
          ? ok({ data: parsed.value, generatedAt: parsed.value.generatedAt, offline: r.value.offline })
          : parsed;
      });
    }
    return this.tasks;
  }

  private async fetchJson(path: string): Promise<Result<{ json: unknown; offline: boolean }>> {
    let response: Response;
    try {
      response = await this.fetcher(path, { cache: 'no-cache' });
    } catch {
      return err('network', 'You are offline and this content was never downloaded.');
    }
    if (!response.ok) {
      return err('content', `The app content is missing (${response.status}). Redeploy the site.`);
    }
    try {
      return ok({ json: await response.json(), offline: response.headers.has(fromCacheHeader) });
    } catch {
      return err('content', 'The app content is damaged. Redeploy the site.');
    }
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

function parseDate(v: unknown): Date | null {
  if (!isString(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const badContent = <T>() => err<T>('content', 'The published content has an unexpected format.');

/** Validates schedule.json (external input) into domain types. */
export function parseScheduleJson(json: unknown): Result<LoadedSchedule & { offline: false }> {
  if (!isRecord(json) || json.version !== contentVersion || !Array.isArray(json.instructors)) {
    return badContent();
  }
  const generatedAt = parseDate(json.generatedAt);
  if (generatedAt === null) return badContent();
  const schedule = new Map<string, readonly Group[]>();
  for (const item of json.instructors as unknown[]) {
    if (!isRecord(item) || !isString(item.name) || !Array.isArray(item.groups)) return badContent();
    const groups: Group[] = [];
    for (const g of item.groups as unknown[]) {
      if (
        !isRecord(g) ||
        !isString(g.day) ||
        !isScheduleDay(g.day) ||
        !isInt(g.hour, 23) ||
        !isInt(g.minute, 59) ||
        !isString(g.course) ||
        !isString(g.rawCell)
      ) {
        return badContent();
      }
      groups.push({
        day: g.day,
        time: clockTime(g.hour, g.minute),
        course: g.course,
        rawCell: g.rawCell,
        ...(isString(g.note) ? { note: g.note } : {}),
      });
    }
    schedule.set(item.name, groups);
  }
  return ok({ data: schedule, generatedAt, offline: false, instructors: [...schedule.keys()] });
}

function parseFile(v: unknown): TaskFileJson | null {
  if (!isRecord(v) || !isString(v.name) || !isString(v.path) || !isString(v.hash)) return null;
  if (!isInt(v.size, Number.MAX_SAFE_INTEGER)) return null;
  // Paths come from our own build, but never let one climb out of content/tasks.
  if (v.path.split('/').some((s) => s === '' || s === '.' || s === '..')) return null;
  if (!/^[a-f0-9]{6,64}$/.test(v.hash)) return null;
  return { name: v.name, path: v.path, size: v.size, hash: v.hash };
}

/** Validates tasks.json (external input) into domain types, naturally sorted. */
export function parseTasksJson(json: unknown): Result<TaskCatalog> {
  if (!isRecord(json) || json.version !== contentVersion || !Array.isArray(json.courses)) {
    return badContent();
  }
  const generatedAt = parseDate(json.generatedAt);
  if (generatedAt === null || !isString(json.name)) return badContent();
  const byName = <T extends { name: string }>(a: T, b: T) => naturalCompare(a.name, b.name);

  const courses: Course[] = [];
  for (const c of json.courses as unknown[]) {
    if (!isRecord(c) || !isString(c.name) || !Array.isArray(c.levels)) return badContent();
    const levels = [];
    for (const l of c.levels as unknown[]) {
      if (!isRecord(l) || !isString(l.name) || !Array.isArray(l.sessions)) return badContent();
      const sessions: Session[] = [];
      for (const s of l.sessions as unknown[]) {
        const file = parseFile(s);
        if (file === null || !isRecord(s) || !Array.isArray(s.attachments)) return badContent();
        const attachments = (s.attachments as unknown[]).map(parseFile);
        if (attachments.some((a) => a === null)) return badContent();
        sessions.push({
          name: file.name,
          size: file.size,
          url: taskFileUrl(file),
          attachments: (attachments as TaskFileJson[]).map((a) => ({
            name: a.name,
            size: a.size,
            url: taskFileUrl(a),
          })),
        });
      }
      levels.push({ name: l.name, sessions: joinSessionFiles(sessions).sort(byName) });
    }
    courses.push({ name: c.name, levels: levels.sort(byName) });
  }
  return ok({ name: json.name, generatedAt, courses: courses.sort(byName) });
}

export type { ScheduleJson, TasksJson };
