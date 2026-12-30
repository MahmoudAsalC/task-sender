import { describe, expect, test, vi } from 'vitest';

import { refreshEverything, type RefreshSteps } from '../src/app/refresh.ts';
import { err, ok } from '../src/core/error/result.ts';

const steps = (overrides: Partial<RefreshSteps> = {}) => ({
  reachSite: vi.fn(async () => true),
  updateApp: vi.fn(async () => undefined),
  refreshSchedule: vi.fn(async () => ok(undefined)),
  ...overrides,
});

describe('refreshEverything', () => {
  test('updates the app and the schedule', async () => {
    const s = steps();
    const result = await refreshEverything(s);
    expect(result).toEqual({ ok: true, value: 'The app, tasks and schedule are up to date.' });
    expect(s.updateApp).toHaveBeenCalledOnce();
    expect(s.refreshSchedule).toHaveBeenCalledOnce();
  });

  test('changes nothing when the phone is offline', async () => {
    const s = steps({ reachSite: vi.fn(async () => Promise.reject(new TypeError('offline'))) });
    const result = await refreshEverything(s);
    expect(!result.ok && result.failure.kind).toBe('network');
    expect(s.updateApp).not.toHaveBeenCalled();
    expect(s.refreshSchedule).not.toHaveBeenCalled();
  });

  test('says so when only the schedule failed', async () => {
    const result = await refreshEverything(steps({ refreshSchedule: async () => err('network', 'x') }));
    expect(result.ok && result.value).toContain("schedule couldn't be read");
  });

  test('still succeeds when the version check fails', async () => {
    const result = await refreshEverything(steps({ updateApp: async () => Promise.reject(new Error('x')) }));
    expect(result.ok).toBe(true);
  });
});
