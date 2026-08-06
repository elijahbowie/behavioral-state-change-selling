import generated from "../generated/manifest.json" with { type: "json" };
import {
  MANIFEST_SOURCE_SHA256,
  METHODOLOGY_VERSION as GENERATED_METHODOLOGY_VERSION,
} from "../generated/manifest-meta.js";
import type { MethodologyManifest } from "./types.js";

function assertManifest(value: unknown): MethodologyManifest {
  if (value === null || typeof value !== "object") {
    throw new Error("Generated manifest is not an object");
  }
  const m = value as Record<string, unknown>;
  if (typeof m["sourceHash"] !== "string" || typeof m["sourceSha256"] !== "string") {
    throw new Error("Generated manifest missing sourceHash/sourceSha256");
  }
  if (m["sourceHash"] !== MANIFEST_SOURCE_SHA256) {
    throw new Error(
      `Manifest sourceHash mismatch: expected ${MANIFEST_SOURCE_SHA256}, got ${m["sourceHash"]}`,
    );
  }
  if (!Array.isArray(m["entries"]) || m["entries"].length === 0) {
    throw new Error("Generated manifest entries missing");
  }
  if (!Array.isArray(m["nodes"]) || !Array.isArray(m["spine"]) || !Array.isArray(m["ladder"])) {
    throw new Error("Generated manifest missing nodes/spine/ladder");
  }
  if (!Array.isArray(m["artifactSchemas"]) || m["artifactSchemas"].length !== 16) {
    throw new Error("Generated manifest must include 16 artifactSchemas");
  }
  return value as MethodologyManifest;
}

/** Immutable compiler output (rich + flat). */
export const MANIFEST: MethodologyManifest = assertManifest(generated);

export { MANIFEST_SOURCE_SHA256, GENERATED_METHODOLOGY_VERSION };

/**
 * Return the compiler-generated methodology manifest.
 * Always the real generated artifact — no stub fallback.
 */
export function loadManifest(): MethodologyManifest {
  return MANIFEST;
}

export function getManifest(): MethodologyManifest {
  return MANIFEST;
}
