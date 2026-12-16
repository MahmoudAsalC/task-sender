const levelToken = /\b(?:l|lvl|level)\s*\.?\s*\d+\b/gi;

/**
 * A level glued to the course word: "webl5", "WEBL2". Requires 3+ letters
 * before the "l" and at most 2 digits, and is skipped for "html5"-style
 * names via `gluedExceptions`.
 */
const gluedLevel = /\b([a-z]{3,})l(\d{1,2})\b/gi;
const gluedExceptions = new Set(['htm', 'htm5']);
const noiseWords = /\b(?:on\s*-?\s*line|online|offline|pr|private|pravite|privte|privat)\b/gi;
const stray = /[-_/|,()[\]]+/g;
const spaces = /\s+/g;

/**
 * Cleans a raw schedule cell into a course name: drops outdated level
 * tokens ("L1", "l 6", "Level 3") and delivery words ("online", "pr",
 * "private"), then collapses whitespace.
 *
 * "Web OnLine L5" → "Web", "Robot l 6" → "Robot", "Mobil App L1" →
 * "Mobil App". Returns the trimmed original if cleaning removes everything.
 */
export function cleanCourseName(raw: string): string {
  const cleaned = raw
    .replace(gluedLevel, (whole, word: string) =>
      gluedExceptions.has(word.toLowerCase()) ? whole : word,
    )
    .replace(levelToken, ' ')
    .replace(noiseWords, ' ')
    .replace(stray, ' ')
    .replace(spaces, ' ')
    .trim();
  return cleaned === '' ? raw.trim().replace(spaces, ' ') : cleaned;
}

/** Lower-case, alphanumeric-only form used for fuzzy comparisons. */
export const normalizeForMatch = (text: string): string =>
  cleanCourseName(text)
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ ]/g, ' ')
    .replace(spaces, ' ')
    .trim();
