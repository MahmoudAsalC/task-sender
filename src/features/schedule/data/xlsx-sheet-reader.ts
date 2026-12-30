/**
 * Decodes an .xlsx into plain string grids (one per worksheet) so the
 * layout parser does not depend on the xlsx library. The app imports it
 * lazily: SheetJS is large and only needed to refresh the schedule.
 */
import * as XLSX from 'xlsx';

import { clockLabel, clockTimeFromDayFraction } from '../../../core/utils/clock-time.ts';
import type { SheetGrid } from './schedule-grid-parser.ts';

/** Throws if `bytes` is not a readable workbook. */
export function readWorkbook(bytes: Uint8Array): SheetGrid[] {
  const book = XLSX.read(bytes, { type: 'array', cellDates: false });
  return book.SheetNames.map((name) => ({
    name: name.trim(),
    rows: XLSX.utils
      .sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, raw: true, defval: '', blankrows: true })
      .map((row) => row.map(cellText)),
    notes: sheetNotes(book.Sheets[name]!),
  }));
}

/** The notes of a sheet, at the same row and column as `sheet_to_json` gives the cells. */
function sheetNotes(sheet: XLSX.WorkSheet): string[][] {
  const notes: string[][] = [];
  if (sheet['!ref'] === undefined) return notes;
  const { s: start } = XLSX.utils.decode_range(sheet['!ref']);
  for (const [address, cell] of Object.entries(sheet)) {
    if (address.startsWith('!')) continue;
    const comments = (cell as XLSX.CellObject).c;
    if (!comments?.length) continue;
    const { r, c } = XLSX.utils.decode_cell(address);
    (notes[r - start.r] ??= [])[c - start.c] = noteText(comments.map((n) => n.t ?? '').join('\n'));
  }
  return notes;
}

/** Tidies a note: drops the "======" line Google adds and extra blank lines. */
export const noteText = (raw: string): string =>
  raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => !/^={4,}$/.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Flattens a cell to text the way the schedule parser expects. */
export function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') {
    // Excel times are day fractions (10:00 AM = 0.4166…); whole numbers stay numbers.
    const time = Number.isInteger(cell) ? null : clockTimeFromDayFraction(cell);
    return time !== null ? clockLabel(time) : String(cell);
  }
  return String(cell).trim();
}
