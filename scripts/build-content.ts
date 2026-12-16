/**
 * Builds the content published with the web app into public/content/:
 *
 *   tasks/<Course>/<Level>/<file>   the session PDFs and task videos
 *   tasks.json                      the task tree (see content-format.ts)
 *   schedule.json                   each instructor's regular groups
 *
 * The schedule .xlsx itself is never published: only the parsed groups.
 *
 * Sources (flags override environment variables, which override defaults):
 *   --tasks-dir <dir>         a local "Discovery Tasks" folder
 *   --tasks-link <url>        a Drive folder shared "Anyone with the link"  [TASKS_DRIVE_LINK]
 *   --schedule-file <xlsx>    a local schedule workbook
 *   --schedule-link <url>     a Google Sheets / Drive .xlsx link            [SCHEDULE_SHEET_LINK]
 *
 * Usage: node scripts/build-content.ts [flags]
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  contentVersion,
  type ScheduleJson,
  type TaskFileJson,
  type TaskSessionJson,
  type TasksJson,
} from '../src/core/content/content-format.ts';
import {
  driveDownloadUrl,
  driveFolderId,
  driveFolderListingUrl,
  isPdfEntry,
  isVideoEntry,
  looksLikeVideo,
  parseDriveFolderPage,
  safeName,
  sheetXlsxUrls,
  startsWithPdfMagic,
  startsWithZipMagic,
} from '../src/core/content/google-links.ts';
import { parseTaskMap } from '../src/core/content/task-map.ts';
import { fileStem, isPdfFileName, isVideoFileName } from '../src/core/utils/file-names.ts';
import { naturalCompare } from '../src/core/utils/natural-sort.ts';
import { parseWorkbook } from '../src/features/schedule/data/schedule-grid-parser.ts';
import { readWorkbook } from '../src/features/schedule/data/xlsx-sheet-reader.ts';

/** Public share links, not secrets. Override with the env vars above. */
const defaults = {
  tasksLink: 'https://drive.google.com/drive/folders/10w1LhhdliNXI91gTLOET9oN4o3X2Y24X?usp=sharing',
  scheduleLink:
    'https://docs.google.com/spreadsheets/d/13L5PA2CH1xFY-zwEZSGE-VpWklwD-2Zv/edit?usp=drivesdk&rtpof=true&sd=true',
};

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, 'public', 'content');
const stagingDir = join(root, 'public', '.content-staging');

const maxFileBytes = 95 * 1024 * 1024; // GitHub Pages rejects files over 100 MB.
const maxScheduleBytes = 20 * 1024 * 1024;
const parallelDownloads = 4;
const timeoutMs = 60_000;

const { values: args } = parseArgs({
  options: {
    'tasks-dir': { type: 'string' },
    'tasks-link': { type: 'string' },
    'schedule-file': { type: 'string' },
    'schedule-link': { type: 'string' },
  },
});

// ---------------------------------------------------------------- download

class DownloadError extends Error {}

async function download(
  url: string,
  { maxBytes, looksValid }: { maxBytes: number; looksValid: (head: Uint8Array) => boolean },
): Promise<Uint8Array> {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (response.status === 401 || response.status === 403) {
    throw new DownloadError('not shared with "Anyone with the link"');
  }
  if (!response.ok) throw new DownloadError(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
    throw new DownloadError(`larger than ${maxBytes >> 20} MB`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new DownloadError(`larger than ${maxBytes >> 20} MB`);
  if (!looksValid(bytes.subarray(0, 8))) {
    throw new DownloadError('unexpected content (a sign-in page? check the sharing settings)');
  }
  return bytes;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new DownloadError(`HTTP ${response.status} for ${url}`);
  return response.text();
}

/** Live counter on a terminal; a single final line in CI logs. */
function progress(label: string, done: number, total?: number) {
  const text = `  ${label} ${done}${total === undefined ? '' : `/${total}`}`;
  if (process.stdout.isTTY) process.stdout.write(`\r${text}`);
  else if (done === total) console.log(text);
}

async function runPool<T>(items: readonly T[], worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: parallelDownloads }, async () => {
      while (next < items.length) await worker(items[next++]!);
    }),
  );
}

// ------------------------------------------------------------------- tasks

interface SourceFile {
  /** Course / Level / file name, each already a safe path segment. */
  readonly segments: readonly [string, string, string];
  readonly read: () => Promise<Uint8Array>;
}

const isTaskFile = (name: string) => isPdfFileName(name) || isVideoFileName(name);

function validFor(name: string) {
  return isPdfFileName(name) ? startsWithPdfMagic : looksLikeVideo;
}

async function listDriveTasks(link: string): Promise<{ name: string; files: SourceFile[] }> {
  const folderId = driveFolderId(link);
  if (folderId === null) throw new Error(`Not a Google Drive folder link: ${link}`);
  let folders = 0;
  const read = async (id: string) => {
    const page = parseDriveFolderPage(await fetchText(driveFolderListingUrl(id)));
    progress('folders scanned', ++folders);
    return page;
  };

  const rootPage = await read(folderId);

  // Only publish what the uploaded build lists: uploading into the same
  // folder leaves renamed levels and files from older builds behind.
  const mapEntry = rootPage.entries.find((e) => !e.isFolder && e.name === 'MAP.csv');
  const listed = mapEntry
    ? parseTaskMap(await fetchText(driveDownloadUrl(mapEntry.id)))
    : null;
  if (listed === null) console.warn('  no MAP.csv in the Drive folder: publishing every file');
  let leftovers = 0;

  const files: SourceFile[] = [];
  for (const course of rootPage.entries.filter((e) => e.isFolder)) {
    for (const level of (await read(course.id)).entries.filter((e) => e.isFolder)) {
      for (const f of (await read(level.id)).entries.filter((e) => isPdfEntry(e) || isVideoEntry(e))) {
        if (listed !== null && !listed.has(`${course.name}/${level.name}/${f.name}`)) {
          leftovers++;
          continue;
        }
        files.push({
          segments: [safeName(course.name), safeName(level.name), safeName(f.name)],
          read: () => download(driveDownloadUrl(f.id), { maxBytes: maxFileBytes, looksValid: validFor(f.name) }),
        });
      }
    }
  }
  if (process.stdout.isTTY) process.stdout.write('\n');
  console.log(`  ${folders} folders scanned`);
  if (listed !== null) {
    console.log(`  MAP.csv lists ${listed.size} files; ${leftovers} older files on Drive ignored`);
    if (files.length < listed.size) {
      console.warn(`  ${listed.size - files.length} files listed in MAP.csv are missing on Drive`);
    }
  }
  return { name: rootPage.title ?? 'Tasks', files };
}

async function listLocalTasks(dir: string): Promise<{ name: string; files: SourceFile[] }> {
  const visible = async (path: string) =>
    (await readdir(path, { withFileTypes: true })).filter(
      (e) => !e.name.startsWith('.') && e.name !== '__MACOSX',
    );
  const files: SourceFile[] = [];
  for (const course of (await visible(dir)).filter((e) => e.isDirectory())) {
    for (const level of (await visible(join(dir, course.name))).filter((e) => e.isDirectory())) {
      const levelDir = join(dir, course.name, level.name);
      for (const f of (await visible(levelDir)).filter((e) => e.isFile() && isTaskFile(e.name))) {
        const path = join(levelDir, f.name);
        files.push({
          segments: [safeName(course.name), safeName(level.name), safeName(f.name)],
          read: async () => {
            if ((await stat(path)).size > maxFileBytes) {
              throw new DownloadError(`larger than ${maxFileBytes >> 20} MB`);
            }
            const bytes = new Uint8Array(await readFile(path));
            if (!validFor(f.name)(bytes.subarray(0, 8))) throw new DownloadError('not a valid file');
            return bytes;
          },
        });
      }
    }
  }
  return { name: resolve(dir).split(/[\\/]/).pop() ?? 'Tasks', files };
}

/** Copies every file into staging/tasks and returns the task tree. */
async function buildTasks(source: { name: string; files: SourceFile[] }): Promise<TasksJson> {
  if (!source.files.some((f) => isPdfFileName(f.segments[2]))) {
    throw new Error('The tasks source has no Course / Level / Session.pdf files.');
  }
  const written = new Map<string, TaskFileJson>();
  const skipped: string[] = [];
  let done = 0;
  await runPool(source.files, async (file) => {
    const path = file.segments.join('/');
    try {
      const bytes = await file.read();
      const target = join(stagingDir, 'tasks', ...file.segments);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
      written.set(path, { name: file.segments[2], path, size: bytes.length, hash });
    } catch (e) {
      skipped.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
    }
    progress('files', ++done, source.files.length);
  });
  if (process.stdout.isTTY) process.stdout.write('\n');
  if (skipped.length > 0) console.warn(`  skipped ${skipped.length}:\n    ${skipped.join('\n    ')}`);

  // Course → Level → sessions (PDFs), each with the videos of the same name.
  const tree = new Map<string, Map<string, TaskFileJson[]>>();
  for (const f of written.values()) {
    const [course, level] = f.path.split('/') as [string, string];
    const levels = tree.get(course) ?? new Map<string, TaskFileJson[]>();
    tree.set(course, levels);
    levels.set(level, [...(levels.get(level) ?? []), f]);
  }
  const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => naturalCompare(a, b));
  return {
    version: contentVersion,
    generatedAt: new Date().toISOString(),
    name: source.name,
    courses: sorted(tree).map(([course, levels]) => ({
      name: course,
      levels: sorted(levels).map(([level, files]) => ({
        name: level,
        sessions: files
          .filter((f) => isPdfFileName(f.name))
          .sort((a, b) => naturalCompare(a.name, b.name))
          .map(
            (pdf): TaskSessionJson => ({
              ...pdf,
              attachments: files.filter(
                (v) => isVideoFileName(v.name) && fileStem(v.name) === fileStem(pdf.name),
              ),
            }),
          ),
      })),
    })),
  };
}

// ---------------------------------------------------------------- schedule

async function downloadSchedule(link: string): Promise<Uint8Array> {
  const urls = sheetXlsxUrls(link);
  if (urls.length === 0) throw new Error(`Not a Google Sheets or Drive file link: ${link}`);
  let last: unknown;
  for (const url of urls) {
    try {
      return await download(url, { maxBytes: maxScheduleBytes, looksValid: startsWithZipMagic });
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`Could not download the schedule: ${last instanceof Error ? last.message : last}`);
}

function buildSchedule(xlsx: Uint8Array): ScheduleJson {
  const schedule = parseWorkbook(readWorkbook(xlsx));
  return {
    version: contentVersion,
    generatedAt: new Date().toISOString(),
    instructors: [...schedule].map(([name, groups]) => ({
      name,
      groups: groups.map((g) => ({
        day: g.day,
        hour: g.time.hour,
        minute: g.time.minute,
        course: g.course,
        rawCell: g.rawCell,
      })),
    })),
  };
}

// -------------------------------------------------------------------- main

async function main() {
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(stagingDir, { recursive: true });
  try {
    console.log('Schedule…');
    const xlsx = args['schedule-file']
      ? new Uint8Array(await readFile(args['schedule-file']))
      : await downloadSchedule(args['schedule-link'] || process.env.SCHEDULE_SHEET_LINK || defaults.scheduleLink);
    const schedule = buildSchedule(xlsx);
    console.log(`  ${schedule.instructors.length} instructors`);

    console.log('Tasks…');
    const source = args['tasks-dir']
      ? await listLocalTasks(args['tasks-dir'])
      : await listDriveTasks(args['tasks-link'] || process.env.TASKS_DRIVE_LINK || defaults.tasksLink);
    const tasks = await buildTasks(source);
    const count = tasks.courses.flatMap((c) => c.levels.flatMap((l) => l.sessions)).length;
    console.log(`  ${tasks.courses.length} courses, ${count} sessions`);

    await writeFile(join(stagingDir, 'schedule.json'), JSON.stringify(schedule));
    await writeFile(join(stagingDir, 'tasks.json'), JSON.stringify(tasks));

    // Swap in only once everything succeeded.
    await rm(outDir, { recursive: true, force: true });
    await rename(stagingDir, outDir);
    console.log(`Done → ${outDir}`);
  } finally {
    await rm(stagingDir, { recursive: true, force: true });
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
