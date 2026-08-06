/**
 * Soft-import helpers for packages that sibling agents may still be building.
 * Tests call these and skip with a clear TODO when the target is unavailable.
 */

export type SoftImportResult<T> =
  | { ok: true; mod: T }
  | { ok: false; reason: string };

export async function softImport<T = unknown>(
  specifier: string,
): Promise<SoftImportResult<T>> {
  try {
    const mod = (await import(specifier)) as T;
    return { ok: true, mod };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: `TODO: soft-import failed for ${specifier}: ${message}`,
    };
  }
}

/** Production package names that must never appear in fixture dependency edges. */
export const PRODUCTION_PACKAGE_NAMES = [
  "@entrepreneurialimpactcollective/bscs-sdk",
  "@entrepreneurialimpactcollective/bscs-mcp",
  "@entrepreneurialimpactcollective/bscs-worker",
  "@entrepreneurialimpactcollective/bscs-compiler",
] as const;

/** Modules / path fragments that must not land in production dependency graphs. */
export const FIXTURE_MODULE_MARKERS = [
  "@entrepreneurialimpactcollective/bscs-conformance",
  "packages/conformance",
  "conformance/fixtures",
  "conformance/registrar",
  "test-only-registrar",
  "everything-server",
] as const;
