import { normalizeForMatch } from '../../../core/utils/course-name.ts';

/** Minimum similarity (0..1) for a fuzzy match to count. */
const threshold = 0.6;

/**
 * Index into `folderNames` of the course folder that best matches a
 * schedule course name, or null if nothing is similar enough.
 * Case-insensitive and tolerant of typos ("Mobil App" → "Mobile App").
 */
export function bestFolderMatch(courseName: string, folderNames: readonly string[]): number | null {
  const target = normalizeForMatch(courseName);
  if (target === '') return null;
  let bestIndex: number | null = null;
  let bestScore = 0;
  folderNames.forEach((name, i) => {
    const score = similarity(target, normalizeForMatch(name));
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  });
  return bestScore >= threshold ? bestIndex : null;
}

/** Similarity of two normalized names in 0..1. */
export function similarity(a: string, b: string): number {
  if (a === '' || b === '') return 0;
  if (a === b) return 1;
  const compactA = a.replaceAll(' ', '');
  const compactB = b.replaceAll(' ', '');
  if (compactA === compactB) return 0.98;

  // One is a whole-word containment of the other ("web" vs "web development").
  const wordsA = new Set(a.split(' '));
  const wordsB = new Set(b.split(' '));
  const containsAll = (x: Set<string>, y: Set<string>) => [...y].every((w) => x.has(w));
  if (containsAll(wordsA, wordsB) || containsAll(wordsB, wordsA)) {
    const shorter = Math.min(wordsA.size, wordsB.size);
    const longer = Math.max(wordsA.size, wordsB.size);
    return 0.8 + (0.15 * shorter) / longer;
  }

  const editScore =
    1 - levenshtein(compactA, compactB) / Math.max(compactA.length, compactB.length);

  // Token-level fuzzy overlap helps with reordered or partly typo'd words.
  let matched = 0;
  for (const wa of wordsA) {
    if ([...wordsB].some((wb) => wordClose(wa, wb))) matched++;
  }
  const tokenScore = matched / Math.max(wordsA.size, wordsB.size);
  return editScore > tokenScore ? editScore : tokenScore * 0.95;
}

function wordClose(a: string, b: string): boolean {
  if (a === b) return true;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 4) return false;
  return levenshtein(a, b) <= (maxLen >= 7 ? 2 : 1);
}

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = curr;
  }
  return prev[b.length]!;
}
