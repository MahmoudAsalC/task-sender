import { afterEach, describe, expect, test, vi } from 'vitest';

import { ShareService } from '../../src/features/sending/data/share-service.ts';

const pdf = () => new File(['%PDF-1.7'], 'Session 1.pdf', { type: 'application/pdf' });

function stubShare(impl: (data: ShareData) => Promise<void>) {
  const share = vi.fn(impl);
  vi.stubGlobal('navigator', { share });
  return share;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ShareService.share', () => {
  // Regression: sending the caption text along with the PDF made WhatsApp
  // disappear from the Android share sheet.
  test('shares the file alone, without text', async () => {
    const share = stubShare(async () => undefined);
    const file = pdf();
    await new ShareService().share(file);
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });

  test('reports a completed share', async () => {
    stubShare(async () => undefined);
    expect(await new ShareService().share(pdf())).toEqual({ ok: true, value: 'shared' });
  });

  test('treats closing the share sheet as cancelled, not an error', async () => {
    stubShare(async () => {
      throw new DOMException('closed', 'AbortError');
    });
    expect(await new ShareService().share(pdf())).toEqual({ ok: true, value: 'cancelled' });
  });

  test('asks to tap again when the browser blocks the share', async () => {
    stubShare(async () => {
      throw new DOMException('no gesture', 'NotAllowedError');
    });
    const result = await new ShareService().share(pdf());
    expect(!result.ok && result.failure.kind).toBe('unsupported');
  });
});
