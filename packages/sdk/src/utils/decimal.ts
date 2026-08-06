/**
 * Decimal helpers: nonnegative canonical decimal strings, no exponent, ≤24 sig digits.
 * Uses decimal.js-light at precision 80.
 *
 * Default ESM import (not createRequire) so the module also boots on Cloudflare Workers
 * where `import.meta.url` is unavailable to `createRequire`.
 */

import DecimalJs from "decimal.js-light";

type DecimalConstructor = {
  new (value?: string | number): Decimal;
  set(config: Record<string, unknown>): void;
};

type Decimal = {
  times(n: string | number | Decimal): Decimal;
  plus(n: string | number | Decimal): Decimal;
  minus(n: string | number | Decimal): Decimal;
  toFixed(): string;
  isZero(): boolean;
};

const Decimal = DecimalJs as unknown as DecimalConstructor;

Decimal.set({
  precision: 80,
  toExpNeg: -1e9,
  toExpPos: 1e9,
});

const CANONICAL_DECIMAL = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const MAX_SIG = 24;

export function isCanonicalNonnegativeDecimal(raw: string): boolean {
  if (!CANONICAL_DECIMAL.test(raw)) return false;
  if (
    raw.includes("e") ||
    raw.includes("E") ||
    raw.includes("+") ||
    raw.includes("-")
  ) {
    return false;
  }
  const digits = raw.replace(".", "").replace(/^0+/, "") || "0";
  if (digits === "0") return true;
  return digits.length <= MAX_SIG;
}

export function parseDecimal(raw: string): Decimal | null {
  if (!isCanonicalNonnegativeDecimal(raw)) return null;
  return new Decimal(raw);
}

/** Normalize to non-exponent decimal string (trim trailing zeros after point). */
export function formatCanonicalDecimal(value: Decimal): string {
  let s = value.toFixed();
  if (s.includes(".")) {
    s = s.replace(/\.?0+$/, "");
    if (s === "" || s === "-") s = "0";
  }
  if (s.startsWith("-") && value.isZero()) return "0";
  return s;
}

export { Decimal };
