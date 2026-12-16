/**
 * Google Drive / Sheets link parsing and the public HTML folder listing.
 * Used by the content build (scripts/build-content.ts), which runs on a
 * server: browsers cannot read these Google URLs (no CORS headers).
 */
import { isPdfFileName, isVideoFileName } from '../utils/file-names.ts';

const idPattern = /^[A-Za-z0-9_-]{10,}$/;

function googleUrl(input: string): URL | null {
  try {
    const url = new URL(input.trim());
    return ['drive.google.com', 'drive.usercontent.google.com', 'docs.google.com'].includes(url.hostname)
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Folder id of a `drive.google.com/drive/folders/<id>` share link, or null. */
export const driveFolderId = (input: string): string | null =>
  googleUrl(input)?.pathname.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null;

/**
 * File id of a Drive or Sheets link: `/file/d/<id>`, `/spreadsheets/d/<id>`,
 * `?id=<id>`. Null when there is none.
 */
export function driveFileId(input: string): string | null {
  const url = googleUrl(input);
  if (url === null) return null;
  const id =
    url.pathname.match(/\/(?:file|spreadsheets)\/d\/([A-Za-z0-9_-]{10,})/)?.[1] ??
    url.searchParams.get('id');
  return id !== null && idPattern.test(id) ? id : null;
}

/**
 * Direct download that also skips Drive's "can't scan for viruses" page
 * shown for files over ~100 MB.
 */
export const driveDownloadUrl = (fileId: string): string =>
  `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;

export const driveFolderListingUrl = (folderId: string): string =>
  `https://drive.google.com/embeddedfolderview?id=${folderId}`;

/**
 * URLs that download a Google Sheets link as .xlsx, best first. A
 * "Publish to web" link has one; a normal share link can be a native
 * Google Sheet (export) or an uploaded .xlsx (plain download).
 */
export function sheetXlsxUrls(input: string): string[] {
  const url = googleUrl(input);
  if (url === null) return [];
  const published = url.pathname.match(/\/spreadsheets\/d\/e\/([A-Za-z0-9_-]{10,})/)?.[1];
  if (published !== undefined) {
    return [`https://docs.google.com/spreadsheets/d/e/${published}/pub?output=xlsx`];
  }
  const id = driveFileId(input);
  if (id === null) return [];
  return url.pathname.includes('/spreadsheets/')
    ? [`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, driveDownloadUrl(id)]
    : [driveDownloadUrl(id)];
}

export interface DriveFolderEntry {
  readonly id: string;
  readonly name: string;
  readonly isFolder: boolean;
}

export const isPdfEntry = (e: DriveFolderEntry): boolean => !e.isFolder && isPdfFileName(e.name);
export const isVideoEntry = (e: DriveFolderEntry): boolean => !e.isFolder && isVideoFileName(e.name);

const entryPattern =
  /<div class="flip-entry" id="entry-([A-Za-z0-9_-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]*)<\/div>/g;

const unescapeHtml = (s: string): string =>
  s
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');

/**
 * Parses a `drive.google.com/embeddedfolderview?id=…` page: Google's
 * public, key-less listing of a folder shared with "Anyone with the link".
 */
export function parseDriveFolderPage(html: string): { title: string | null; entries: DriveFolderEntry[] } {
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1]?.trim();
  return {
    title: title ? unescapeHtml(title) : null,
    entries: [...html.matchAll(entryPattern)].map((m) => ({
      id: m[1]!,
      name: unescapeHtml(m[3]!.trim()),
      isFolder: m[2]!.includes('/folders/'),
    })),
  };
}

/** File-system-safe single path segment. */
export function safeName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    // No leading/trailing dots or spaces: rules out "." / ".." and names
    // Windows storage cannot hold.
    .replace(/^[. ]+|[. ]+$/g, '');
  return cleaned === '' ? '_' : cleaned;
}

/** PDF files start with "%PDF". */
export const startsWithPdfMagic = (head: Uint8Array): boolean =>
  head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;

/** .xlsx and .zip files both start with "PK". */
export const startsWithZipMagic = (head: Uint8Array): boolean =>
  head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b;

/** Rejects an HTML page served instead of a video (not shared, quota). */
export const looksLikeVideo = (head: Uint8Array): boolean => head.length > 0 && head[0] !== 0x3c;
