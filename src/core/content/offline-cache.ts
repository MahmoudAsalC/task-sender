import type { TaskCatalog } from '../../features/tasks/domain/tasks.ts';

/** Cache the service worker (public/sw.js) keeps task files in. Keep in sync. */
export const taskFilesCache = 'task-files';

const allFiles = (catalog: TaskCatalog) =>
  catalog.courses.flatMap((c) =>
    c.levels.flatMap((l) => l.sessions.flatMap((s) => [s, ...s.attachments])),
  );

/** Task files saved on the device for offline sending. */
export class OfflineCache {
  private readonly available = typeof caches !== 'undefined';

  /** Deletes cached files that are no longer published (old versions). */
  async prune(catalog: TaskCatalog): Promise<void> {
    if (!this.available) return;
    try {
      const keep = new Set(allFiles(catalog).map((f) => new URL(f.url, location.href).href));
      const cache = await caches.open(taskFilesCache);
      for (const request of await cache.keys()) {
        if (!keep.has(request.url)) await cache.delete(request);
      }
    } catch {
      // Best effort: a full cache only costs space.
    }
  }

  /** Total size of the PDFs, for "Save offline (12 MB)". */
  pdfBytes(catalog: TaskCatalog): number {
    return catalog.courses
      .flatMap((c) => c.levels.flatMap((l) => l.sessions))
      .reduce((sum, s) => sum + s.size, 0);
  }

  /**
   * Downloads every session PDF through the service worker, which keeps
   * them. Videos are left out (large); they are kept once sent.
   */
  async savePdfs(catalog: TaskCatalog, onProgress: (done: number, total: number) => void): Promise<number> {
    const urls = catalog.courses.flatMap((c) => c.levels.flatMap((l) => l.sessions.map((s) => s.url)));
    let done = 0;
    let failed = 0;
    let next = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (next < urls.length) {
          const url = urls[next++]!;
          try {
            const response = await fetch(url);
            if (!response.ok) failed++;
            else await response.arrayBuffer();
          } catch {
            failed++;
          }
          onProgress(++done, urls.length);
        }
      }),
    );
    return failed;
  }
}
