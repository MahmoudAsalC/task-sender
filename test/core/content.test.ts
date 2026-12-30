import { describe, expect, test } from 'vitest';

import { contentVersion } from '../../src/core/content/content-format.ts';
import {
  ContentRepository,
  fromCacheHeader,
  parseScheduleJson,
  parseTasksJson,
} from '../../src/core/content/content-repository.ts';
import {
  driveFileId,
  driveFolderId,
  parseDriveFolderPage,
  safeName,
  sheetXlsxUrls,
  startsWithPdfMagic,
  startsWithZipMagic,
} from '../../src/core/content/google-links.ts';
import { catalogPdfs } from '../../src/core/content/offline-cache.ts';

const file = (path: string, hash = 'abcdef12') => ({ name: path.split('/').pop()!, path, size: 10, hash });

const tasksJson = (sessions: unknown[] = [{ ...file('Python/L1/Session 10.pdf'), attachments: [] }]) => ({
  version: contentVersion,
  generatedAt: '2026-12-16T05:00:00.000Z',
  name: 'Discovery Tasks',
  courses: [{ name: 'Python', levels: [{ name: 'L1', sessions }] }],
});

describe('parseTasksJson', () => {
  test('builds encoded, versioned URLs', () => {
    const result = parseTasksJson(tasksJson());
    expect(result.ok && result.value.courses[0]!.levels[0]!.sessions[0]!.url).toBe(
      'content/tasks/Python/L1/Session%2010.pdf?v=abcdef12',
    );
  });

  test('sorts sessions naturally', () => {
    const result = parseTasksJson(
      tasksJson([
        { ...file('Python/L1/Session 10.pdf'), attachments: [] },
        { ...file('Python/L1/Session 2.pdf'), attachments: [] },
      ]),
    );
    expect(result.ok && result.value.courses[0]!.levels[0]!.sessions.map((s) => s.name)).toEqual([
      'Session 2.pdf',
      'Session 10.pdf',
    ]);
  });

  test('keeps attachments', () => {
    const result = parseTasksJson(
      tasksJson([{ ...file('Scratch/L1/Task 1.pdf'), attachments: [file('Scratch/L1/Task 1.mp4')] }]),
    );
    expect(result.ok && result.value.courses[0]!.levels[0]!.sessions[0]!.attachments[0]!.name).toBe('Task 1.mp4');
  });

  test('offline saving covers the summary joined to a task, but not the video', () => {
    const result = parseTasksJson(
      tasksJson([
        { ...file('Scratch/L1/Session 1 - Summary.pdf'), attachments: [] },
        { ...file('Scratch/L1/Session 1 - Task.pdf'), attachments: [file('Scratch/L1/Session 1 - Task.mp4')] },
      ]),
    );
    expect(result.ok && catalogPdfs(result.value).map((f) => f.name)).toEqual([
      'Session 1 - Task.pdf',
      'Session 1 - Summary.pdf',
    ]);
  });

  test.each([
    ['a path that climbs out', 'Python/../../secret.pdf'],
    ['an empty segment', 'Python//a.pdf'],
  ])('rejects %s', (_, path) => {
    expect(parseTasksJson(tasksJson([{ ...file(path), attachments: [] }])).ok).toBe(false);
  });

  test('rejects a non-hex hash', () => {
    expect(parseTasksJson(tasksJson([{ ...file('P/L/a.pdf', 'x"><script>'), attachments: [] }])).ok).toBe(false);
  });

  test('rejects another content version', () => {
    expect(parseTasksJson({ ...tasksJson(), version: contentVersion + 1 }).ok).toBe(false);
  });
});

describe('parseScheduleJson', () => {
  const valid = {
    version: contentVersion,
    generatedAt: '2026-12-16T05:00:00.000Z',
    instructors: [
      { name: 'NABIL', groups: [{ day: 'friday', hour: 13, minute: 0, course: 'Robot', rawCell: 'Robot L1' }] },
    ],
  };

  test('reads instructors and groups', () => {
    const result = parseScheduleJson(valid);
    expect(result.ok && result.value.instructors).toEqual(['NABIL']);
    expect(result.ok && result.value.data.get('NABIL')![0]!.time).toEqual({ hour: 13, minute: 0 });
  });

  test('rejects an unknown day or an out-of-range time', () => {
    const bad = (g: object) => ({ ...valid, instructors: [{ name: 'X', groups: [{ ...valid.instructors[0]!.groups[0], ...g }] }] });
    expect(parseScheduleJson(bad({ day: 'funday' })).ok).toBe(false);
    expect(parseScheduleJson(bad({ hour: 24 })).ok).toBe(false);
  });
});

describe('ContentRepository', () => {
  const schedule = { version: contentVersion, generatedAt: '2026-12-16T05:00:00.000Z', instructors: [] };
  const respond = (body: unknown, init: ResponseInit = {}) =>
    (async () => new Response(JSON.stringify(body), init)) as unknown as typeof fetch;

  test('marks answers from the offline cache', async () => {
    const repo = new ContentRepository(respond(schedule, { headers: { [fromCacheHeader]: '1' } }));
    const result = await repo.loadSchedule();
    expect(result.ok && result.value.offline).toBe(true);
  });

  test('reports a network failure', async () => {
    const repo = new ContentRepository((async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch);
    const result = await repo.loadSchedule();
    expect(!result.ok && result.failure.kind).toBe('network');
  });

  test('reports missing content', async () => {
    const repo = new ContentRepository(respond({}, { status: 404 }));
    const result = await repo.loadTasks();
    expect(!result.ok && result.failure.kind).toBe('content');
  });

  test('loads once until forced', async () => {
    let calls = 0;
    const repo = new ContentRepository((async () => {
      calls++;
      return new Response(JSON.stringify(schedule));
    }) as unknown as typeof fetch);
    await repo.loadSchedule();
    await repo.loadSchedule();
    await repo.loadSchedule(true);
    expect(calls).toBe(2);
  });
});

describe('google links', () => {
  test('reads a folder id', () => {
    expect(driveFolderId('https://drive.google.com/drive/folders/10w1LhhdliNXI91gTLOET9oN4o3X2Y24X?usp=sharing')).toBe(
      '10w1LhhdliNXI91gTLOET9oN4o3X2Y24X',
    );
    expect(driveFolderId('https://example.com/drive/folders/10w1LhhdliNXI91gTLOET9oN4o3X2Y24X')).toBeNull();
  });

  test('reads file ids from file, open and sheet links', () => {
    expect(driveFileId('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing')).toBe('1AbCdEfGhIjK');
    expect(driveFileId('https://drive.google.com/open?id=1AbCdEfGhIjK')).toBe('1AbCdEfGhIjK');
    expect(driveFileId('https://drive.google.com/open?id=short')).toBeNull();
  });

  test('a sheet link exports as xlsx, then falls back to a plain download', () => {
    expect(sheetXlsxUrls('https://docs.google.com/spreadsheets/d/13L5PA2CH1xFY-zwEZSGE-VpWklwD-2Zv/edit#gid=0')).toEqual([
      'https://docs.google.com/spreadsheets/d/13L5PA2CH1xFY-zwEZSGE-VpWklwD-2Zv/export?format=xlsx',
      'https://drive.usercontent.google.com/download?id=13L5PA2CH1xFY-zwEZSGE-VpWklwD-2Zv&export=download&confirm=t',
    ]);
  });

  test('a published sheet link uses the publish URL', () => {
    expect(sheetXlsxUrls('https://docs.google.com/spreadsheets/d/e/2PACX-1vAbCdEf/pubhtml')).toEqual([
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vAbCdEf/pub?output=xlsx',
    ]);
  });

  test('rejects non-Google links', () => {
    expect(sheetXlsxUrls('https://example.com/spreadsheets/d/13L5PA2CH1xFY-zwEZSGE')).toEqual([]);
  });

  test('parses a public folder listing', () => {
    const html = `<title>Discovery Tasks</title>
      <div class="flip-entry" id="entry-1AbCdEfGhIjK"><a href="https://drive.google.com/drive/folders/1AbCdEfGhIjK">
      <div class="flip-entry-title">Python &amp; AI</div></a></div>
      <div class="flip-entry" id="entry-2AbCdEfGhIjK"><a href="https://drive.google.com/file/d/2AbCdEfGhIjK/view">
      <div class="flip-entry-title">Session 1.pdf</div></a></div>`;
    expect(parseDriveFolderPage(html)).toEqual({
      title: 'Discovery Tasks',
      entries: [
        { id: '1AbCdEfGhIjK', name: 'Python & AI', isFolder: true },
        { id: '2AbCdEfGhIjK', name: 'Session 1.pdf', isFolder: false },
      ],
    });
  });

  test('safeName strips path characters and dot names', () => {
    expect(safeName('a/b:c')).toBe('a_b_c');
    expect(safeName('..')).toBe('_');
    expect(safeName(' .hidden. ')).toBe('hidden');
  });

  test('checks file signatures', () => {
    expect(startsWithPdfMagic(new TextEncoder().encode('%PDF-1.7'))).toBe(true);
    expect(startsWithPdfMagic(new TextEncoder().encode('<html>'))).toBe(false);
    expect(startsWithZipMagic(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true);
  });
});
