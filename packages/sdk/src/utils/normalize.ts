/**
 * Value comparison key normalization:
 * NFKC → trim → Unicode-whitespace collapse → locale-independent lowercase.
 * Sort by Unicode code point. Collisions are INVALID_INPUT.
 */

const UNICODE_WS = /[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+/gu;

export function normalizeComparisonKey(raw: string): string {
  return raw
    .normalize("NFKC")
    .trim()
    .replace(UNICODE_WS, " ")
    .toLocaleLowerCase("en-US");
}

export function compareCodePoint(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ca = a.codePointAt(i)!;
    const cb = b.codePointAt(i)!;
    if (ca !== cb) return ca - cb;
    // Skip continuation if surrogate pair consumed — codePointAt handles BMP;
    // for non-BMP, advance index when code point > 0xFFFF.
    if (ca > 0xffff) i++;
  }
  return a.length - b.length;
}

export type KeyCollision = {
  key: string;
  indices: number[];
};

/**
 * Normalize keys and detect collisions. Returns sorted unique keys or collision.
 */
export function normalizeUniqueKeys(
  rawKeys: readonly string[],
):
  | { ok: true; keys: string[]; order: number[] }
  | { ok: false; collision: KeyCollision } {
  const seen = new Map<string, number>();
  const pairs: { key: string; index: number }[] = [];
  for (let i = 0; i < rawKeys.length; i++) {
    const key = normalizeComparisonKey(rawKeys[i]!);
    const prev = seen.get(key);
    if (prev !== undefined) {
      return { ok: false, collision: { key, indices: [prev, i] } };
    }
    seen.set(key, i);
    pairs.push({ key, index: i });
  }
  pairs.sort((a, b) => compareCodePoint(a.key, b.key));
  return {
    ok: true,
    keys: pairs.map((p) => p.key),
    order: pairs.map((p) => p.index),
  };
}
