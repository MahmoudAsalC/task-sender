import { describeGroupKey } from '../../schedule/domain/group.ts';

export interface HistoryEntry {
  readonly id: number;
  readonly groupKey: string;
  readonly course: string;
  readonly level: string;
  readonly sessionFile: string;
  /** "Course/Level/Session 3.pdf". */
  readonly relativePath: string;
  readonly caption: string;
  readonly sentAt: Date;
}

/** Optional filters for the history screen. null = no filter. */
export interface HistoryFilter {
  readonly groupKey: string | null;
  readonly course: string | null;
}

export const noFilter: HistoryFilter = { groupKey: null, course: null };

export const matchesFilter = (f: HistoryFilter, e: HistoryEntry): boolean =>
  (f.groupKey === null || e.groupKey === f.groupKey) &&
  (f.course === null || e.course === f.course);

/** Newest first; ties broken by id. */
export const byNewest = (a: HistoryEntry, b: HistoryEntry): number =>
  b.sentAt.getTime() - a.sentAt.getTime() || b.id - a.id;

/** The most recent entry of each group. */
export function latestPerGroup(entries: readonly HistoryEntry[]): Map<string, HistoryEntry> {
  const latest = new Map<string, HistoryEntry>();
  for (const e of [...entries].sort(byNewest)) {
    if (!latest.has(e.groupKey)) latest.set(e.groupKey, e);
  }
  return latest;
}

/** For one group: relative path → most recent send date ("Sent ✓" badges). */
export function sentFilesForGroup(
  entries: readonly HistoryEntry[],
  groupKey: string,
): Map<string, Date> {
  const sent = new Map<string, Date>();
  for (const e of [...entries].sort(byNewest)) {
    if (e.groupKey === groupKey && !sent.has(e.relativePath)) sent.set(e.relativePath, e.sentAt);
  }
  return sent;
}

/**
 * RFC 4180 CSV (CRLF line endings, quoted fields, UTF-8 BOM so Excel shows
 * Arabic and emoji correctly).
 */
export function buildHistoryCsv(entries: readonly HistoryEntry[]): string {
  const header = ['id', 'group', 'course', 'level', 'session', 'relative_path', 'caption', 'sent_at'];
  const rows = entries.map((e) => [
    String(e.id),
    describeGroupKey(e.groupKey),
    e.course,
    e.level,
    e.sessionFile,
    e.relativePath,
    e.caption,
    e.sentAt.toISOString(),
  ]);
  return '﻿' + [header, ...rows].map((r) => r.map(csvEscape).join(',') + '\r\n').join('');
}

function csvEscape(value: string): string {
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
