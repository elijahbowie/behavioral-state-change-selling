/**
 * @entrepreneurialimpactcollective/bscs-sdk — Behavioral State-Change Selling TypeScript SDK
 *
 * Public API for MCP adapters (1:1 wrap of the six operations).
 */

export type * from "./types/index.js";
export type {
  MethodologyManifest,
  ManifestEntry,
  ManifestNode,
  ManifestSpineRow,
  ManifestLadderStep,
  ArtifactSchema,
  DerivedArtifact,
} from "./manifest/types.js";

export {
  ARTIFACT_KINDS,
  KINDS_REQUIRING_INVARIANT_FOR_AUDIT_READY,
  requiredAttestationsFor,
} from "./types/artifact-data.js";

export {
  METHODOLOGY_VERSION,
  QUESTION_IDS,
  DIAGNOSTIC_BARRIER_ON_NO,
  BARRIER_STATE_IDS,
  TRANSITION_IDS,
  TRANSITION_EVIDENCE,
  OPERATIONAL_SPINE_ROWS,
  ACTION_LADDER_STEPS,
  ARTIFACT_SOURCE_SECTIONS,
  DERIVED_ARTIFACT_SECTION_SET,
} from "./constants/canonical.js";

export {
  MANIFEST_SOURCE_SHA256,
  METHODOLOGY_VERSION as GENERATED_METHODOLOGY_VERSION,
  MANIFEST_PATH,
} from "./generated/manifest-meta.js";

export { asKebabId, isKebabId } from "./types/common.js";

export {
  normalizeComparisonKey,
  normalizeUniqueKeys,
  compareCodePoint,
} from "./utils/normalize.js";
export {
  isCanonicalNonnegativeDecimal,
  parseDecimal,
  formatCanonicalDecimal,
} from "./utils/decimal.js";
export {
  aggregateStatus,
  sortFindings,
  compareFindings,
} from "./utils/result.js";

export { validateDraft } from "./artifacts/validate.js";

export { diagnose } from "./operations/diagnose.js";
export type {
  DiagnoseInput,
  DiagnoseOutput,
  DiagnoseAnswer,
} from "./operations/diagnose.js";

export { design } from "./operations/design.js";
export type { DesignInput, DesignOutput } from "./operations/design.js";

export { audit } from "./operations/audit.js";
export type {
  AuditInput,
  AuditOutput,
  ArtifactAuditCheck,
} from "./operations/audit.js";

export { evaluate } from "./operations/evaluate.js";
export type {
  EvaluateInput,
  EvaluateOutput,
  EvidenceItem,
  CriterionAssessment,
  NegativeGuardrail,
  PositiveGuardrail,
} from "./operations/evaluate.js";

export { calculate } from "./operations/calculate.js";
export type {
  CalculateInput,
  CalculateOutput,
  StatusQuoBurdenInput,
  NetDecisionValueInput,
} from "./operations/calculate.js";

export {
  reference,
  excerptPlain,
  toCanonicalMarkdown,
  encodeCursor,
  decodeCursor,
} from "./operations/reference.js";
export type {
  ReferenceRequest,
  ReferenceGetRequest,
  ReferenceSearchRequest,
  ReferenceOutput,
  ReferenceHit,
} from "./operations/reference.js";

export { createSdk } from "./operations/createSdk.js";
export type { BscsSdk } from "./operations/createSdk.js";

export { loadManifest, getManifest, MANIFEST } from "./manifest/loadManifest.js";
