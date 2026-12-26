/**
 * The live schedule sheet. The sheet itself is private: a small Google Apps
 * Script ("Task Sender schedule", see README) reads that one file and returns
 * it as JSON. Used by the content build and by "pull to refresh" in the app.
 */
import { startsWithZipMagic } from './google-links.ts';

export const scheduleServiceUrl =
  'https://script.google.com/macros/s/AKfycbz1Rt4-r5lgzT1ki291jfeHX7l8lD_cibp7OYEoT2OWDoSI_5umjwwgwybYUw2quOhrbw/exec';

const maxReplyLength = 28 * 1024 * 1024; // base64 of a 20 MB sheet

/** Reads the script's reply into the .xlsx bytes. Throws on anything else. */
export function workbookFromReply(reply: string): Uint8Array {
  if (reply.length > maxReplyLength) throw new Error('The schedule is too large.');
  const json: unknown = JSON.parse(reply);
  const xlsx = typeof json === 'object' && json !== null ? (json as { xlsx?: unknown }).xlsx : undefined;
  if (typeof xlsx !== 'string') throw new Error('The schedule script sent an unexpected reply.');
  const bytes = Uint8Array.from(atob(xlsx), (c) => c.charCodeAt(0));
  if (!startsWithZipMagic(bytes.subarray(0, 8))) throw new Error('The schedule is not an .xlsx file.');
  return bytes;
}

/**
 * Downloads the current sheet as .xlsx. Google now and then answers a single
 * request with an error page, so it tries again. Throws the last error.
 */
export async function fetchScheduleWorkbook({
  fetcher = (...a) => fetch(...a),
  attempts = 3,
  pauseMs = 1000,
  timeoutMs = 30_000,
}: {
  fetcher?: typeof fetch;
  attempts?: number;
  pauseMs?: number;
  timeoutMs?: number;
} = {}): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetcher(scheduleServiceUrl, {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return workbookFromReply(await response.text());
    } catch (e) {
      if (attempt >= attempts) throw e;
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
}
