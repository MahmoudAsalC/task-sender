import { isVideoFileName } from '../../../core/utils/file-names.ts';

export interface FileLink {
  readonly name: string;
  /** Absolute URL of the published file. */
  readonly url: string;
}

/**
 * The caption followed by a link to each file ("Send as link"):
 *
 *   📘 Python …
 *
 *   📄 Session 3.pdf
 *   https://…/Session%203.pdf
 */
export function linkMessage(caption: string, links: readonly FileLink[]): string {
  const files = links.map((l) => `${isVideoFileName(l.name) ? '🎬' : '📄'} ${l.name}\n${l.url}`);
  return [caption.trim(), ...files].filter((part) => part !== '').join('\n\n');
}

/**
 * Opens WhatsApp itself (not a web page first) on the recipient's chat with
 * `text` typed in. Without a number, WhatsApp asks for the chat.
 */
export function whatsappChatUrl(recipientNumber: string | null, text: string): string {
  const phone = recipientNumber === null ? '' : `phone=${recipientNumber}&`;
  return `whatsapp://send?${phone}text=${encodeURIComponent(text)}`;
}
