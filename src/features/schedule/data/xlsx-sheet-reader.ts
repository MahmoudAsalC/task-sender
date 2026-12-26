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
  }));
}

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
