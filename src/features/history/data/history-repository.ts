import { err, ok, type Result } from '../../../core/error/result.ts';
import type { KeyValueStore } from '../../../core/storage/key-value-store.ts';
import { byNewest, type HistoryEntry } from '../domain/history.ts';

const key = 'task-sender.history.v1';

interface Row {
  id: number;
  groupKey: string;
  course: string;
  level: string;
  sessionFile: string;
  relativePath: string;
  caption: string;
  sentAt: number;
}

const toRow = (e: HistoryEntry): Row => ({ ...e, sentAt: e.sentAt.getTime() });
const fromRow = (r: Row): HistoryEntry => ({ ...r, sentAt: new Date(r.sentAt) });

function isRow(v: unknown): v is Row {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    Number.isInteger(r.id) &&
    Number.isFinite(r.sentAt) &&
    ['groupKey', 'course', 'level', 'sessionFile', 'relativePath', 'caption'].every(
      (k) => typeof r[k] === 'string',
    )
  );
}

/** Sent-task history in local storage, newest first. */
export class HistoryRepository {
  private readonly store: KeyValueStore;

  constructor(store: KeyValueStore) {
    this.store = store;
  }

  getAll(): Result<HistoryEntry[]> {
    try {
      const raw: unknown = JSON.parse(this.store.get(key) ?? '[]');
      if (!Array.isArray(raw)) return ok([]);
      return ok(raw.filter(isRow).map(fromRow).sort(byNewest));
    } catch {
      return err('storage', 'Could not read the history.');
    }
  }

  add(entry: Omit<HistoryEntry, 'id'>): Result<HistoryEntry> {
    const all = this.getAll();
    if (!all.ok) return all;
    const id = all.value.reduce((max, e) => Math.max(max, e.id), 0) + 1;
    const saved = { ...entry, id };
    const written = this.write([saved, ...all.value]);
    return written.ok ? ok(saved) : written;
  }

  delete(id: number): Result<void> {
    const all = this.getAll();
    return all.ok ? this.write(all.value.filter((e) => e.id !== id)) : all;
  }

  /** Puts back a deleted entry with its original id (undo). */
  restore(entry: HistoryEntry): Result<void> {
    const all = this.getAll();
    if (!all.ok) return all;
    return this.write([...all.value.filter((e) => e.id !== entry.id), entry].sort(byNewest));
  }

  private write(entries: readonly HistoryEntry[]): Result<void> {
    try {
      this.store.set(key, JSON.stringify(entries.map(toRow)));
      return ok(undefined);
    } catch {
      return err('storage', 'Could not save the history. Free some space on the phone and try again.');
    }
  }
}
