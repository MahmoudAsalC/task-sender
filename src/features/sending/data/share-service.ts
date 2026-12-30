import { err, ok, type Result } from '../../../core/error/result.ts';
import type { TaskAsset } from '../../tasks/domain/tasks.ts';
import { whatsappChatUrl, type FileLink } from '../domain/whatsapp-message.ts';

export type ShareOutcome = 'shared' | 'cancelled';

/**
 * Sends tasks by opening the WhatsApp chat with links to the files. The
 * share sheet and download are for app files such as the history export.
 */
export class ShareService {
  canShare(file: File): boolean {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  }

  /**
   * Opens the share sheet with the file alone: adding text hides some apps.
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
