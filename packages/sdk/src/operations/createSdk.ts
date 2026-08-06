import { MANIFEST } from "../manifest/loadManifest.js";
import type { MethodologyManifest } from "../manifest/types.js";
import { diagnose, type DiagnoseInput } from "./diagnose.js";
import { design, type DesignInput } from "./design.js";
import { audit, type AuditInput } from "./audit.js";
import { evaluate, type EvaluateInput } from "./evaluate.js";
import { calculate, type CalculateInput } from "./calculate.js";
import { reference, type ReferenceRequest } from "./reference.js";

/**
 * Bound SDK surface for MCP adapters: identical JSON-serializable Results.
 * Defaults to the compiler-generated `MANIFEST`.
 */
export function createSdk(manifest: MethodologyManifest = MANIFEST) {
  return {
    diagnose: (input: DiagnoseInput) => diagnose(input),
    design: (input: DesignInput) => design(input),
    audit: (input: AuditInput) => audit(input),
    evaluate: (input: EvaluateInput) => evaluate(input),
    calculate: (input: CalculateInput) => calculate(input),
    reference: (request: ReferenceRequest) => reference(request, manifest),
    manifest,
  } as const;
}

export type BscsSdk = ReturnType<typeof createSdk>;
