/**
 * Cap plain-text excerpts at 240 Unicode code points.
 * Longer text becomes the first 239 code points plus U+2026 (…).
 */
export function excerptPlainText(text: string, maxCodePoints = 240): string {
  const normalized = normalizePlainText(text);
  const points = [...normalized];
  if (points.length <= maxCodePoints) {
    return normalized;
  }
  return points.slice(0, maxCodePoints - 1).join("") + "…";
}

/** Collapse Unicode whitespace, trim; preserve internal single spaces. */
export function normalizePlainText(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}
