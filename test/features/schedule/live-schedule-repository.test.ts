import { describe, expect, test } from 'vitest';

import type { LoadedSchedule } from '../../../src/core/content/content-repository.ts';
import { err, ok } from '../../../src/core/error/result.ts';
import { memoryStore, type KeyValueStore } from '../../../src/core/storage/key-value-store.ts';
import {
  LiveScheduleRepository,
  newestSchedule,
} from '../../../src/features/schedule/data/live-schedule-repository.ts';

const now = new Date('2026-12-26T18:00:00.000Z');
const days = ['', 'Friday', 'Saturday', 'Sunday', 'Monday'];
const sheet = (course: string) => [{ name: 'NABIL', rows: [days, ['10:00 AM', course, '', '', '']] }];

const repo = (opts: { store?: KeyValueStore; course?: string; fetchWorkbook?: () => Promise<Uint8Array> } = {}) =>
  new LiveScheduleRepository({
    store: opts.store ?? memoryStore(),
    fetchWorkbook: opts.fetchWorkbook ?? (async () => new Uint8Array()),
    readSheets: async () => (opts.course === '' ? [] : sheet(opts.course ?? 'Python L1')),
    now: () => now,
  });
const offline = async () => {
  throw new TypeError('offline');
};

describe('LiveScheduleRepository', () => {
  test('has nothing saved at first', () => {
    expect(repo().saved()).toBeNull();
  });

  test('refresh reads the sheet and keeps it for the next launch', async () => {
    const store = memoryStore();
    const result = await repo({ store }).refresh();
    expect(result.ok && result.value.generatedAt).toEqual(now);
    expect(repo({ store }).saved()!.data.get('NABIL')![0]!.course).toBe('Python');
  });

  test('a failed download keeps the saved schedule', async () => {
    const store = memoryStore();
    await repo({ store }).refresh();
    const result = await repo({ store, fetchWorkbook: offline }).refresh();
    expect(!result.ok && result.failure.kind).toBe('network');
    expect(repo({ store }).saved()).not.toBeNull();
  });

  test('an unreadable sheet keeps the saved schedule', async () => {
    const store = memoryStore();
    await repo({ store }).refresh();
    const result = await repo({ store, course: '' }).refresh();
    expect(!result.ok && result.failure.kind).toBe('content');
    expect(repo({ store }).saved()).not.toBeNull();
  });

  test('reports a full phone', async () => {
    const store: KeyValueStore = {
      get: () => null,
      set: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    const result = await repo({ store }).refresh();
    expect(!result.ok && result.failure.kind).toBe('storage');
  });

  test('ignores a damaged saved copy', () => {
    expect(repo({ store: memoryStore({ 'task-sender.schedule.v1': '{"version":' }) }).saved()).toBeNull();
  });
});

describe('newestSchedule', () => {
  const at = (hour: number, offline = false): LoadedSchedule => ({
    data: new Map(),
    generatedAt: new Date(Date.UTC(2026, 11, 26, hour)),
    offline,
    instructors: [`${hour}`],
  });
  const shown = (r: ReturnType<typeof newestSchedule>) => (r.ok ? r.value.instructors[0] : r.failure.kind);

  test('uses the published schedule when nothing was refreshed', () => {
    expect(shown(newestSchedule(ok(at(5)), null))).toBe('5');
  });

  test('prefers a later refresh', () => {
    expect(shown(newestSchedule(ok(at(5)), at(9)))).toBe('9');
  });

  test('goes back to the published one after the next morning update', () => {
    expect(shown(newestSchedule(ok(at(12)), at(9)))).toBe('12');
  });

  test('uses the refreshed one when the published one is missing', () => {
    expect(shown(newestSchedule(err('network', 'offline'), at(9)))).toBe('9');
  });

  test('still says the phone is offline', () => {
    const result = newestSchedule(ok(at(5, true)), at(9));
    expect(result.ok && result.value.offline).toBe(true);
  });
});
