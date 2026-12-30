import { parseClockTime, type ClockTime } from '../../../core/utils/clock-time.ts';
import { cleanCourseName } from '../../../core/utils/course-name.ts';
import { parseScheduleDay, type ScheduleDay } from '../../../core/utils/schedule-day.ts';
import { makeupPattern, normalizeName, type Group, type ParsedSchedule } from '../domain/group.ts';

/**
 * Parses a schedule worksheet once it has been flattened to strings.
 *
 * Two workbook layouts are supported (see README):
 * * one worksheet per instructor, named after them → `firstGrid`;
 * * one worksheet with several name-headed blocks → `parseBlocks`.
 *
 * Layout rules:
 * * A header row is any row with at least `minDaysInHeader` day names;
 *   its columns give the day of each grid column (no hardcoded columns).
 * * Every header starts a grid. The time of a grid row is the right-most
 *   time-like cell to the left of the first day column.
 * * The instructor of a grid is a name-like cell on the header row or in
 *   the rows between the previous grid and this header (nearest wins).
 *   A grid with no new name above it belongs to the previous instructor
 *   and is their compensation grid → ignored. Only each instructor's
 *   first grid is used.
 */
type Rows = readonly (readonly string[])[];
type DayColumns = Map<number, ScheduleDay>;

const minDaysInHeader = 4;
const letter = /\p{L}/u;
const digit = /\d/;
const ignoredCellPattern = /^(?:day\s*-?\s*off|off|free|holiday|n\/?a|x+|-+|\.+|ـ+)$/i;
const nonNameWord =
  /^(?:time|times|day|days|الوقت|الميعاد|schedule|total|break|name|instructor|regular|notes?|day\s*off)$/i;

/** Groups of the first (regular) grid on a sheet, or null without a day header. */
export function firstGrid(rows: Rows, notes: Rows = []): Group[] | null {
  const headers = findHeaders(rows);
  if (headers.size === 0) return null;
  const headerRows = [...headers.keys()].sort((a, b) => a - b);
  const first = headerRows[0]!;
  const nextHeader = headerRows[1] ?? rows.length;
  const dayColumns = headers.get(first)!;
  return readGrid(rows, first, dataEnd(rows, first, nextHeader, dayColumns), dayColumns, notes);
}

/** Parses a sheet holding several instructor blocks, each introduced by a name row. */
export function parseBlocks(rows: Rows, notes: Rows = []): ParsedSchedule {
  const headers = findHeaders(rows);
  const headerRows = [...headers.keys()].sort((a, b) => a - b);
  const result = new Map<string, Group[]>();
  let current: string | null = null;
  let gapStart = 0;

  headerRows.forEach((headerRow, k) => {
    const dayColumns = headers.get(headerRow)!;
    const nextHeader = headerRows[k + 1] ?? rows.length;
    const end = dataEnd(rows, headerRow, nextHeader, dayColumns);
    const name = findInstructor(rows, gapStart, headerRow, dayColumns);
    const isNewBlock =
      name !== null && (current === null || normalizeName(name) !== normalizeName(current));
    if (isNewBlock) {
      current = name;
      const seen = [...result.keys()].some((n) => normalizeName(n) === normalizeName(name));
      if (!seen) result.set(name, readGrid(rows, headerRow, end, dayColumns, notes));
    }
    gapStart = end;
  });
  return result;
}

function findHeaders(rows: Rows): Map<number, DayColumns> {
  const headers = new Map<number, DayColumns>();
  rows.forEach((row, r) => {
    const days = dayColumnsOf(row);
    if (days.size >= minDaysInHeader) headers.set(r, days);
  });
  return headers;
}

function dayColumnsOf(row: readonly string[]): DayColumns {
  const days: DayColumns = new Map();
  const seen = new Set<ScheduleDay>();
  row.forEach((cell, c) => {
    const day = parseScheduleDay(cell);
    if (day !== null && !seen.has(day)) {
      days.set(c, day);
      seen.add(day);
    }
  });
  return days;
}

const firstDayColumn = (dayColumns: DayColumns): number => Math.min(...dayColumns.keys());

function rowTime(row: readonly string[], firstDay: number): ClockTime | null {
  for (let c = firstDay - 1; c >= 0; c--) {
    if (c >= row.length) continue;
    const time = parseClockTime(row[c]!);
    if (time !== null) return time;
  }
  return null;
}

/**
 * Exclusive end of the grid body: one past the last row that has a time,
 * stopping early at a "compensation" label row.
 */
function dataEnd(rows: Rows, headerRow: number, nextHeader: number, dayColumns: DayColumns) {
  const firstDay = firstDayColumn(dayColumns);
  let end = headerRow + 1;
  for (let r = headerRow + 1; r < nextHeader; r++) {
    const row = rows[r]!;
    if (rowTime(row, firstDay) !== null) {
      end = r + 1;
    } else if (row.some((cell) => makeupPattern.test(cell))) {
      break;
    }
  }
  return end;
}

function findInstructor(
  rows: Rows,
  gapStart: number,
  headerRow: number,
  dayColumns: DayColumns,
): string | null {
  const onHeader = rows[headerRow]!.filter((cell, c) => !dayColumns.has(c) && isNameCandidate(cell));
  if (onHeader.length > 0) return onHeader[0]!.trim();
  for (let r = headerRow - 1; r >= gapStart; r--) {
    const candidate = rows[r]!.find(isNameCandidate);
    if (candidate !== undefined) return candidate.trim();
  }
  return null;
}

function isNameCandidate(raw: string): boolean {
  const text = raw.trim();
  if (text === '' || text.length > 40) return false;
  if (!letter.test(text) || digit.test(text)) return false;
  if (makeupPattern.test(text)) return false;
  if (nonNameWord.test(text) || ignoredCellPattern.test(text)) return false;
  if (parseScheduleDay(text) !== null) return false;
  return text.split(/\s+/).length <= 4;
}

function readGrid(
  rows: Rows,
  headerRow: number,
  end: number,
  dayColumns: DayColumns,
  notes: Rows,
): Group[] {
  const firstDay = firstDayColumn(dayColumns);
  const groups: Group[] = [];
  for (let r = headerRow + 1; r < end; r++) {
    const row = rows[r]!;
    const time = rowTime(row, firstDay);
    if (time === null) continue;
    for (const [col, day] of dayColumns) {
      if (col >= row.length) continue;
      const cell = row[col]!.trim().replace(/\s+/g, ' ');
      if (isIgnoredCell(cell)) continue;
      const note = notes[r]?.[col];
      groups.push({ day, time, course: cleanCourseName(cell), rawCell: cell, ...(note ? { note } : {}) });
    }
  }
  return groups;
}

function isIgnoredCell(cell: string): boolean {
  if (cell === '') return true;
  if (!letter.test(cell)) return true;
  if (/\d{4,}/.test(cell)) return true;
  if (ignoredCellPattern.test(cell)) return true;
  if (/day\s*-?\s*off/i.test(cell)) return true;
  return parseScheduleDay(cell) !== null;
}

/** A worksheet's tab name, its cells as text and the notes on them (same positions). */
export interface SheetGrid {
  readonly name: string;
  readonly rows: Rows;
  readonly notes?: Rows;
}

/**
 * Parses all worksheets into each instructor's regular groups.
 * * A worksheet whose cells name 2+ instructor blocks is read block by block.
 * * Otherwise the worksheet is one instructor, named after its tab, and only
 *   its first grid is used (the later one is compensation).
 *
 * Throws when no schedule is found.
 */
export function parseWorkbook(sheets: readonly SheetGrid[]): ParsedSchedule {
  const result = new Map<string, readonly Group[]>();
  const add = (name: string, groups: readonly Group[]) => {
    const key = normalizeName(name);
    if (name === '' || [...result.keys()].some((n) => normalizeName(n) === key)) return;
    result.set(name, groups);
  };
  for (const sheet of sheets) {
    const blocks = parseBlocks(sheet.rows, sheet.notes);
    if (blocks.size >= 2) {
      blocks.forEach((groups, name) => add(name, groups));
      continue;
    }
    const groups = firstGrid(sheet.rows, sheet.notes);
    if (groups !== null) add(sheet.name.trim(), groups);
  }
  if (result.size === 0) {
    throw new Error(
      'No schedule found. Each instructor needs a grid with a day-name header row ' +
        '(Friday … Thursday) and times on the left.',
    );
  }
  return result;
}
