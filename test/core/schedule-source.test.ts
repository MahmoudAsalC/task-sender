import { describe, expect, test } from 'vitest';

import { fetchScheduleWorkbook, scheduleServiceUrl, workbookFromReply } from '../../src/core/content/schedule-source.ts';

const zip = [0x50, 0x4b, 3, 4, 0, 0, 0, 0];
const reply = (bytes: number[] = zip) => JSON.stringify({ xlsx: btoa(String.fromCharCode(...bytes)) });

/** Answers each request with the next reply. */
function fakeFetch(replies: (() => Response)[]) {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(url);
    return replies.shift()!();
  }) as unknown as typeof fetch;
  return { fetcher, urls };
}
const googleErrorPage = () => new Response('<!DOCTYPE html><title>Error</title>');
const offline = () => {
  throw new TypeError('offline');
};

describe('workbookFromReply', () => {
  test('decodes the sheet', () => {
    expect([...workbookFromReply(reply())]).toEqual(zip);
  });

  test.each([
    ['an error page', '<html>'],
    ['a reply without a sheet', '{"error":"x"}'],
    ['a file that is not .xlsx', reply([1, 2, 3, 4, 5, 6, 7, 8])],
  ])('rejects %s', (_, text) => {
    expect(() => workbookFromReply(text)).toThrow();
  });
});

describe('fetchScheduleWorkbook', () => {
  test('asks the schedule script', async () => {
    const { fetcher, urls } = fakeFetch([() => new Response(reply())]);
    await fetchScheduleWorkbook({ fetcher });
    expect(urls).toEqual([scheduleServiceUrl]);
  });

  test.each([
    ['an error page', googleErrorPage],
    ['a failed request', offline],
    ['a server error', () => new Response('', { status: 500 })],
  ])('tries again after %s', async (_, first) => {
    const { fetcher } = fakeFetch([first, () => new Response(reply())]);
    expect([...(await fetchScheduleWorkbook({ fetcher, pauseMs: 0 }))]).toEqual(zip);
  });

  test('gives up after the last attempt', async () => {
    const { fetcher, urls } = fakeFetch([offline, offline, offline]);
    await expect(fetchScheduleWorkbook({ fetcher, attempts: 2, pauseMs: 0 })).rejects.toThrow('offline');
    expect(urls).toHaveLength(2);
  });
});
