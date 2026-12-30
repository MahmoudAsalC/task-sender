import { defaultCaptionTemplate } from '../../sending/domain/caption.ts';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  /** The class group admin who forwards the tasks, digits only. */
  readonly recipientNumber: string | null;
  readonly instructorName: string | null;
  readonly captionTemplate: string;
  readonly theme: ThemePreference;
  readonly onboardingDone: boolean;
}

/** The tasks WhatsApp number used until an instructor sets another one. */
export const defaultRecipientNumber = '201055011413';

/** Earlier tasks numbers. Phones that saved one move to the current number. */
const retiredRecipientNumbers = new Set(['201070842466']);

/** The number to use for a saved one: replaces a missing or retired number. */
export const currentRecipientNumber = (saved: string | null): string =>
  saved === null || retiredRecipientNumbers.has(saved) ? defaultRecipientNumber : saved;

export const defaultSettings: AppSettings = {
  recipientNumber: defaultRecipientNumber,
  instructorName: null,
  captionTemplate: defaultCaptionTemplate,
  theme: 'system',
  onboardingDone: false,
};

/**
 * Strips spaces, dashes, brackets and a leading "+" / "00" from a typed
 * phone number so "+20 10-1234 5678" becomes "201012345678".
 */
export function normalizeRecipientNumber(input: string): string {
  let digits = input.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

/**
 * Returns an error message, or null when `normalized` is a valid
 * international number (digits only, country code first, 10–15 digits).
 */
export function validateRecipientNumber(normalized: string): string | null {
  if (normalized === '') return 'Enter the WhatsApp number.';
  if (!/^\d+$/.test(normalized)) return 'Use digits only, e.g. 201012345678.';
  if (normalized.startsWith('0')) return 'Start with the country code (e.g. 20), not 0.';
  if (normalized.length < 10 || normalized.length > 15) {
    return 'An international number has 10–15 digits.';
  }
  return null;
}
