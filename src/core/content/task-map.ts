/**
 * `MAP.csv`, written by tool/build_tasks_folder.py next to the tasks it
 * builds: one row per file, `new_path` ("Course/Level/file.pdf") first.
 *
 * Uploading a new build into the existing Drive folder merges it with the
 * old one (renamed levels and files stay behind), so the content build
 * publishes only the files the uploaded MAP.csv lists.
 */

/** Splits one CSV line (RFC 4180: "quoted, ""escaped"" fields"). */
function csvFields(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields;
}

/**
 * The `new_path` of every row. Throws when the text is not a MAP.csv (no
 * `new_path` header) so a broken upload can't empty the app.
 */
export function parseTaskMap(text: string): Set<string> {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  const header = csvFields(lines[0] ?? '');
  const column = header.indexOf('new_path');
  if (column === -1) throw new Error('MAP.csv has no "new_path" column.');
  const paths = new Set<string>();
  for (const line of lines.slice(1)) {
    const path = csvFields(line)[column]?.trim();
    if (path) paths.add(path);
  }
  if (paths.size === 0) throw new Error('MAP.csv lists no files.');
  return paths;
}
