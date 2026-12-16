import { err, ok, type Result } from '../../../core/error/result.ts';
import { mimeTypeForFileName } from '../../../core/utils/file-names.ts';
import type { TaskAsset } from '../../tasks/domain/tasks.ts';
import { whatsappChatUrl, type FileLink } from '../domain/whatsapp-message.ts';

export type ShareOutcome = 'shared' | 'cancelled';

/**
 * Hands task files to the phone's share sheet (Web Share API), where the
 * user picks WhatsApp and the chat. Works in Safari / Chrome on iPhone and
 * Chrome on Android.
 */
export class ShareService {
  /**
   * Downloads the files (or reads them from the offline cache) so the share
   * can start straight from the tap: iPhone only allows sharing right after
   * a tap, not after a slow download.
   */
  async prepare(asset: TaskAsset): Promise<Result<File>> {
    let response: Response;
    try {
      response = await fetch(asset.url);
    } catch {
      return err('network', `Could not download "${asset.name}". Check the connection and try again.`);
    }
    if (!response.ok) {
      return err('content', `"${asset.name}" is missing from the site. Rebuild the content.`);
    }
    try {
      const blob = await response.blob();
      return ok(new File([blob], asset.name, { type: mimeTypeForFileName(asset.name) }));
    } catch {
      return err('network', `Could not download "${asset.name}". Check the connection and try again.`);
    }
  }

  canShare(file: File): boolean {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  }

  /**
   * Shares the file alone. Adding text turns it into a mixed share that
   * Android apps match less reliably: WhatsApp was missing from the share
   * sheet. The caption goes through the clipboard instead (`copy`).
   * Must be called directly from a tap handler.
   */
  async share(file: File): Promise<Result<ShareOutcome>> {
    try {
      await navigator.share({ files: [file] });
      return ok('shared');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return ok('cancelled');
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        return err('unsupported', 'The phone blocked sharing. Tap the button again.');
      }
      return err('unexpected', 'Could not open the share sheet.');
    }
  }

  /**
   * WhatsApp often drops the text of a file share, so the caption is also
   * put on the clipboard for a Paste. Best effort: never blocks the send.
   */
  copy(text: string): void {
    navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  /** Fallback where file sharing is unavailable: saves the file to the device. */
  download(file: File): void {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** Opens the WhatsApp app on the recipient's chat with `text` typed in. */
  openChat(recipientNumber: string | null, text: string): void {
    location.href = whatsappChatUrl(recipientNumber, text);
  }

  /** Public link to a published task file. */
  linkFor(asset: TaskAsset): FileLink {
    return { name: asset.name, url: new URL(asset.url, location.href).href };
  }
}
