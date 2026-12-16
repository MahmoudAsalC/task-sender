const pdfExtension = /\.pdf$/i;
const extension = /\.[^./\\]+$/;

/** Video formats WhatsApp accepts and the tasks content uses. */
export const videoExtensions = new Set(['.mp4', '.m4v', '.mov', '.3gp', '.webm']);

/** "Session 3.pdf" → "Session 3". */
export const withoutPdfExtension = (fileName: string): string =>
  fileName.replace(pdfExtension, '');

/** "Task 1.mp4" → "Task 1" (any extension). */
export const fileStem = (fileName: string): string => fileName.replace(extension, '');

/** Lower-case extension including the dot, or '' when there is none. */
export const fileExtension = (fileName: string): string =>
  extension.exec(fileName)?.[0].toLowerCase() ?? '';

export const isPdfFileName = (fileName: string): boolean => fileExtension(fileName) === '.pdf';

export const isVideoFileName = (fileName: string): boolean =>
  videoExtensions.has(fileExtension(fileName));

/** MIME type for files the app shares. */
export function mimeTypeForFileName(fileName: string): string {
  switch (fileExtension(fileName)) {
    case '.pdf':
      return 'application/pdf';
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mov':
      return 'video/quicktime';
    case '.3gp':
      return 'video/3gpp';
    case '.webm':
      return 'video/webm';
    default:
      return 'application/octet-stream';
  }
}
