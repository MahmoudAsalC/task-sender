const chunk = /(\d+)|(\D+)/g;

/**
 * Compares strings so that embedded numbers sort numerically,
 * e.g. "Session 2" < "Session 10". Case-insensitive.
 */
export function naturalCompare(a: string, b: string): number {
  const aParts = [...a.toLowerCase().matchAll(chunk)];
  const bParts = [...b.toLowerCase().matchAll(chunk)];
  const n = Math.min(aParts.length, bParts.length);
  for (let i = 0; i < n; i++) {
    const aNum = aParts[i]![1];
    const bNum = bParts[i]![1];
    let cmp: number;
    if (aNum !== undefined && bNum !== undefined) {
      const x = BigInt(aNum);
      const y = BigInt(bNum);
      cmp = x < y ? -1 : x > y ? 1 : aNum.length - bNum.length;
    } else {
      cmp = compareCodeUnits(aParts[i]![0], bParts[i]![0]);
    }
    if (cmp !== 0) return cmp;
  }
  const lengthCmp = aParts.length - bParts.length;
  return lengthCmp !== 0 ? lengthCmp : compareCodeUnits(a, b);
}

const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
