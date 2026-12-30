import { describe, expect, test } from 'vitest';

import { memoryStore, type KeyValueStore } from '../../src/core/storage/key-value-store.ts';
import { HistoryRepository } from '../../src/features/history/data/history-repository.ts';
import { SettingsRepository } from '../../src/features/settings/data/settings-repository.ts';
import {
  defaultRecipientNumber,
  defaultSettings,
  validateRecipientNumber,
} from '../../src/features/settings/domain/settings.ts';

const failingWrites = (): KeyValueStore => ({
  get: () => null,
  set: () => {
    throw new DOMException('full', 'QuotaExceededError');
  },
});

const sent = (day: number) => ({
  groupKey: 'friday|10:00 AM|Python',
  course: 'Python',
  level: 'L1',
  sessionFile: `S${day}.pdf`,
  relativePath: `Python/L1/S${day}.pdf`,
  caption: 'c',
  sentAt: new Date(2026, 11, day),
});

describe('HistoryRepository', () => {
  test('adds entries with increasing ids, newest first', () => {
    const repo = new HistoryRepository(memoryStore());
    repo.add(sent(1));
    repo.add(sent(3));
    const all = repo.getAll();
    expect(all.ok && all.value.map((e) => [e.id, e.sessionFile])).toEqual([
      [2, 'S3.pdf'],
      [1, 'S1.pdf'],
    ]);
  });

  test('restores a deleted entry with its id', () => {
    const repo = new HistoryRepository(memoryStore());
    const added = repo.add(sent(1));
    if (!added.ok) throw new Error('add failed');
    repo.delete(added.value.id);
    expect(repo.getAll()).toEqual({ ok: true, value: [] });
    repo.restore(added.value);
    const all = repo.getAll();
    expect(all.ok && all.value).toEqual([added.value]);
  });

  test('ignores damaged rows', () => {
    const repo = new HistoryRepository(memoryStore({ 'task-sender.history.v1': '[{"id":"x"}]' }));
    expect(repo.getAll()).toEqual({ ok: true, value: [] });
  });

  test('reports a storage failure when the phone is full', () => {
    const result = new HistoryRepository(failingWrites()).add(sent(1));
    expect(!result.ok && result.failure.kind).toBe('storage');
  });
});

describe('SettingsRepository', () => {
  test('the default tasks number is a valid international number', () => {
    expect(validateRecipientNumber(defaultRecipientNumber)).toBeNull();
  });

  test('starts with defaults', () => {
    expect(new SettingsRepository(memoryStore()).current).toEqual(defaultSettings);
  });

  test('uses the default tasks number on a new install', () => {
    expect(new SettingsRepository(memoryStore()).current.recipientNumber).toBe('201055011413');
  });

  test('moves a phone that saved the old tasks number to the new one', () => {
    const store = memoryStore({ 'task-sender.settings.v1': '{"recipientNumber":"201070842466"}' });
    expect(new SettingsRepository(store).current.recipientNumber).toBe('201055011413');
  });

  test('gives older installs without a saved number the default', () => {
    const store = memoryStore({ 'task-sender.settings.v1': '{"instructorName":"NABIL"}' });
    expect(new SettingsRepository(store).current.recipientNumber).toBe(defaultRecipientNumber);
  });

  test('keeps a number the instructor saved', () => {
    const store = memoryStore({ 'task-sender.settings.v1': '{"recipientNumber":"201012345678"}' });
    expect(new SettingsRepository(store).current.recipientNumber).toBe('201012345678');
  });

  test('saves and reloads', () => {
    const store = memoryStore();
    new SettingsRepository(store).update({ instructorName: 'NABIL', theme: 'dark' });
    const reloaded = new SettingsRepository(store).current;
    expect(reloaded.instructorName).toBe('NABIL');
    expect(reloaded.theme).toBe('dark');
  });

  test('falls back to defaults for damaged or unknown values', () => {
    const store = memoryStore({ 'task-sender.settings.v1': '{"theme":"neon","captionTemplate":""}' });
    const s = new SettingsRepository(store).current;
    expect(s.theme).toBe('system');
    expect(s.captionTemplate).toBe(defaultSettings.captionTemplate);
  });

  test('keeps the old settings when saving fails', () => {
    const repo = new SettingsRepository(failingWrites());
    const result = repo.update({ instructorName: 'NABIL' });
    expect(!result.ok && result.failure.kind).toBe('storage');
    expect(repo.current.instructorName).toBeNull();
  });
});
