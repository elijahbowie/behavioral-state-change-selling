/** Shared utility types for the BSCS SDK. */

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly DeepPartial<U>[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export type KebabId = string & { readonly __brand: "KebabId" };
export type ArtifactId = KebabId;

export function isKebabId(value: string): value is KebabId {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function asKebabId(value: string): KebabId | null {
  return isKebabId(value) ? (value as KebabId) : null;
}

export type QuestionId =
  | "Q1"
  | "Q2"
  | "Q3"
  | "Q4"
  | "Q5"
  | "Q6"
  | "Q7"
  | "Q8"
  | "Q9";

export type DiagnosticAnswer = "yes" | "no" | "unknown";

export type BarrierStateId =
  | "unaware"
  | "unconcerned"
  | "misattributing"
  | "unconvinced"
  | "uncertain"
  | "constrained"
  | "uncoordinated"
  | "unprompted"
  | "unreinforced";

export type TransitionId =
  | "unaware-to-recognizing"
  | "unconcerned-to-prioritized"
  | "misattributing-to-updated"
  | "unconvinced-to-confident"
  | "uncertain-to-risk-acceptable"
  | "constrained-to-enabled"
  | "uncoordinated-to-aligned"
  | "unprompted-to-acting"
  | "unreinforced-to-adopted";

export type EvidenceKind =
  | "statement"
  | "prediction"
  | "choice"
  | "behavior"
  | "continued_behavior"
  | "engagement";

export type CallerJudgment = "changed" | "not_changed" | "inconclusive";

export type AssessmentStatus = "met" | "unmet" | "unknown";

export type NegativeGuardrailJudgment =
  | "not_worsened"
  | "worsened"
  | "unknown";

export type PositiveGuardrailJudgment =
  | "improved"
  | "not_improved"
  | "unknown";

export type AttestationValue = "met" | "unmet" | "unknown";

export type AttestationCode =
  | "ONE_OBSERVABLE_NEXT_ACTION"
  | "ONE_PRIMARY_STATE_TRANSITION"
  | "ONE_BEHAVIOR_REQUEST"
  | "INVARIANT_PROPOSITION_REF"
  | "COMPARABLE_OPTIONS_BOUNDS"
  | "DECISION_UNIT_BOUNDS"
  | "CANONICAL_SPINE"
  | "CANONICAL_LADDER"
  | "STATE_PACKET_SIX_FIELDS"
  | "CAUSAL_MODEL_POLICY"
  | "STRUCTURAL_COMPLETE";

export type FindingStatus = "fail" | "unknown" | "pass";

export type FindingCode =
  | "MISSING_FIELD"
  | "INVALID_FIELD"
  | "UNKNOWN_KEY"
  | "SINGULAR_RULE"
  | "ATTESTATION_UNMET"
  | "ATTESTATION_UNKNOWN"
  | "UNRESOLVED_REFERENCE"
  | "UNKNOWN_REFERENCE"
  | "DUPLICATE_ID"
  | "DUPLICATE_REFERENCE_TARGET"
  | "INVARIANT_CONTINUITY_MISSING"
  | "INVARIANT_CONTINUITY_CONFLICT"
  | "CRITERION_COLLISION"
  | "CANONICAL_LITERAL_OVERRIDE"
  | "JUDGMENT_CONFLICT"
  | "ENGAGEMENT_ONLY"
  | "MISSING_JUDGMENT"
  | "MIXED_ASSESSMENTS"
  | "GUARDRAIL_WORSENED"
  | "UNSUPPORTED_CALCULATION"
  | "INVALID_DECIMAL"
  | "INVALID_CURSOR";

export type Issue = {
  path: string;
  message: string;
  code?: FindingCode;
};

export type Warning = {
  code: string;
  message: string;
};

export type Meta = {
  methodologyVersion: string;
  operation:
    | "diagnose"
    | "design"
    | "audit"
    | "evaluate"
    | "calculate"
    | "reference";
  sourceHash: string;
};

export type ResultErrorCode =
  | "INVALID_INPUT"
  | "UNKNOWN_REFERENCE"
  | "INVALID_CURSOR"
  | "UNSUPPORTED_CALCULATION";

export type ResultError = {
  code: ResultErrorCode;
  message: string;
  issues?: Issue[];
};

export type Result<T> =
  | { ok: true; data: T; warnings: Warning[]; meta: Meta }
  | { ok: false; error: ResultError; warnings: Warning[]; meta: Meta };

export type Finding = {
  code: FindingCode;
  status: FindingStatus;
  path: string;
  message: string;
  artifactId?: ArtifactId;
};

export type ArtifactKind =
  | "behavior-specification"
  | "decision-unit"
  | "state-flip-design-unit"
  | "invariant-proposition"
  | "operational-spine"
  | "future-simulation"
  | "value-construction"
  | "action-ladder"
  | "commercial-transition"
  | "state-packet"
  | "decision-environment"
  | "experiment"
  | "state-flip-brief"
  | "campaign-brief"
  | "container-brief"
  | "individual-asset-brief";

export type RouteInstruction =
  | "advance"
  | "retry-mechanism"
  | "re-diagnose"
  | "collect-stronger-evidence"
  | "hold";

export type Route =
  | {
      branch: "changed" | "not_changed" | "inconclusive";
      instruction: RouteInstruction;
    }
  | null;

export type CalculationKind = "status-quo-burden" | "net-decision-value";

export type NegativeGuardrailId =
  | "cancellations"
  | "fit-quality"
  | "regret"
  | "adoption"
  | "support-burden"
  | "refunds"
  | "trust"
  | "long-term-value";

export type PositiveGuardrailId =
  | "appropriate-action-likelihood"
  | "action-quality-stability";
