import { parseScheduleJson, type LoadedSchedule } from '../../../core/content/content-repository.ts';
import { fetchScheduleWorkbook } from '../../../core/content/schedule-source.ts';
import { err, ok, type Result } from '../../../core/error/result.ts';
import type { KeyValueStore } from '../../../core/storage/key-value-store.ts';
import { parseWorkbook, type SheetGrid } from './schedule-grid-parser.ts';
import { toScheduleJson } from './schedule-json.ts';

const key = 'task-sender.schedule.v1';

export interface LiveScheduleOptions {
  readonly store: KeyValueStore;
  readonly fetchWorkbook?: () => Promise<Uint8Array>;
  /** SheetJS is large, so it is only loaded when a sheet has to be read. */
  readonly readSheets?: (bytes: Uint8Array) => Promise<SheetGrid[]>;
  readonly now?: () => Date;
  /** The instructor whose session notes are kept on this phone. */
  readonly notesFor?: () => string | null;
}

/** The schedule read straight from the sheet, kept on the phone. */
export class LiveScheduleRepository {
  private readonly store: KeyValueStore;
  private readonly fetchWorkbook: () => Promise<Uint8Array>;
  private readonly readSheets: (bytes: Uint8Array) => Promise<SheetGrid[]>;
  private readonly now: () => Date;
  private readonly notesFor: () => string | null;

  constructor(options: LiveScheduleOptions) {
    this.store = options.store;
    this.fetchWorkbook = options.fetchWorkbook ?? (() => fetchScheduleWorkbook({ attempts: 2 }));
    this.readSheets =
      options.readSheets ?? (async (bytes) => (await import('./xlsx-sheet-reader.ts')).readWorkbook(bytes));
    this.now = options.now ?? (() => new Date());
    this.notesFor = options.notesFor ?? (() => null);
  }

  /** The last refreshed schedule, or null when there is none (or it is damaged). */
  saved(): LoadedSchedule | null {
    try {
      const parsed = parseScheduleJson(JSON.parse(this.store.get(key) ?? 'null'));
      return parsed.ok ? parsed.value : null;
    } catch {
      return null;
    }
  }

  /** Downloads the current sheet and keeps it. A failure leaves the saved copy alone. */
  async refresh(): Promise<Result<LoadedSchedule>> {
    let bytes: Uint8Array;
    try {
      bytes = await this.fetchWorkbook();
    } catch {
      return err('network', "Couldn't get the latest schedule. Check your connection and try again.");
    }
    let json: string;
    try {
      const schedule = parseWorkbook(await this.readSheets(bytes));
      json = JSON.stringify(toScheduleJson(schedule, this.now(), this.notesFor()));
    } catch {
      return err('content', "The schedule sheet couldn't be read. Its layout may have changed.");
    }
    const parsed = parseScheduleJson(JSON.parse(json));
    if (!parsed.ok) return parsed;
    try {
      this.store.set(key, json);
    } catch {
      return err('storage', 'Could not save the schedule. Free some space on the phone and try again.');
    }
    return parsed;
  }
}

/**
 * The schedule to show: the one published with the app every morning, or the
 * one refreshed on this phone when that is newer.
 */
export function newestSchedule(
  published: Result<LoadedSchedule>,
  refreshed: LoadedSchedule | null,
): Result<LoadedSchedule> {
  if (refreshed === null) return published;
  if (!published.ok) return ok(refreshed);
  return refreshed.generatedAt > published.value.generatedAt
    ? ok({ ...refreshed, offline: published.value.offline })
    : published;
}
