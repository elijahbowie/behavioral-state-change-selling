import {
  TRANSITION_EVIDENCE,
  TRANSITION_IDS,
} from "../constants/canonical.js";
import type {
  AssessmentStatus,
  CallerJudgment,
  EvidenceKind,
  Finding,
  NegativeGuardrailId,
  NegativeGuardrailJudgment,
  PositiveGuardrailId,
  PositiveGuardrailJudgment,
  Result,
  Route,
  RouteInstruction,
  TransitionId,
} from "../types/common.js";
import { createMeta, invalidInput, okResult, sortFindings } from "../utils/result.js";

export type EvidenceItem = {
  kind: EvidenceKind;
  summary: string;
};

export type CriterionAssessment = {
  criterionId: string;
  status: AssessmentStatus;
};

export type NegativeGuardrail = {
  id: NegativeGuardrailId;
  judgment: NegativeGuardrailJudgment;
};

export type PositiveGuardrail = {
  id: PositiveGuardrailId;
  judgment: PositiveGuardrailJudgment;
};

export type EvaluateInput = {
  transitionId: TransitionId;
  judgment?: CallerJudgment;
  evidence: EvidenceItem[];
  assessments: CriterionAssessment[];
  negativeGuardrails: NegativeGuardrail[];
  positiveGuardrails: PositiveGuardrail[];
};

export type EvaluateOutput = {
  outcome: CallerJudgment;
  trace: {
    transitionId: TransitionId;
    evidenceKinds: EvidenceKind[];
    assessments: CriterionAssessment[];
    judgmentConflict: boolean;
    engagementOnly: boolean;
    missingJudgment: boolean;
  };
  quality: {
    negativeGuardrails: NegativeGuardrail[];
    positiveGuardrails: PositiveGuardrail[];
    anyWorsened: boolean;
    positivesImproved: boolean | null;
  };
  successful: boolean | null;
  route: Route;
  findings: Finding[];
};

const EVIDENCE_KINDS = new Set<EvidenceKind>([
  "statement",
  "prediction",
  "choice",
  "behavior",
  "continued_behavior",
  "engagement",
]);

const NEGATIVE_IDS: NegativeGuardrailId[] = [
  "cancellations",
  "fit-quality",
  "regret",
  "adoption",
  "support-burden",
  "refunds",
  "trust",
  "long-term-value",
];

const POSITIVE_IDS: PositiveGuardrailId[] = [
  "appropriate-action-likelihood",
  "action-quality-stability",
];

function routeFor(
  branch: "changed" | "not_changed" | "inconclusive",
): { branch: typeof branch; instruction: RouteInstruction } {
  switch (branch) {
    case "changed":
      return { branch, instruction: "advance" };
    case "not_changed":
      return { branch, instruction: "retry-mechanism" };
    case "inconclusive":
      return { branch, instruction: "collect-stronger-evidence" };
    default: {
      const _exhaustive: never = branch;
      return _exhaustive;
    }
  }
}

export function evaluate(input: EvaluateInput): Result<EvaluateOutput> {
  const meta = createMeta("evaluate");
  if (input === null || typeof input !== "object") {
    return invalidInput("evaluate input must be an object", meta);
  }
  if (
    typeof input.transitionId !== "string" ||
    !(TRANSITION_IDS as readonly string[]).includes(input.transitionId)
  ) {
    return invalidInput("transitionId must be one of the nine canonical IDs", meta);
  }
  if (!Array.isArray(input.evidence) || input.evidence.length < 1) {
    return invalidInput("evidence must be a non-empty array", meta);
  }
  if (!Array.isArray(input.assessments)) {
    return invalidInput("assessments must be an array", meta);
  }
  if (!Array.isArray(input.negativeGuardrails) || input.negativeGuardrails.length !== 8) {
    return invalidInput("negativeGuardrails must contain all 8 guardrails", meta);
  }
  if (!Array.isArray(input.positiveGuardrails) || input.positiveGuardrails.length !== 2) {
    return invalidInput("positiveGuardrails must contain both positive criteria", meta);
  }

  for (let i = 0; i < input.evidence.length; i++) {
    const e = input.evidence[i];
    if (
      e === null ||
      typeof e !== "object" ||
      !EVIDENCE_KINDS.has(e.kind) ||
      typeof e.summary !== "string"
    ) {
      return invalidInput(`evidence[${i}] is malformed`, meta);
    }
  }

  const expectedCriteria = TRANSITION_EVIDENCE[input.transitionId];
  const expectedIds = new Set(expectedCriteria.map((c) => c.id));
  for (let i = 0; i < input.assessments.length; i++) {
    const a = input.assessments[i];
    if (
      a === null ||
      typeof a !== "object" ||
      typeof a.criterionId !== "string" ||
      !expectedIds.has(a.criterionId) ||
      (a.status !== "met" && a.status !== "unmet" && a.status !== "unknown")
    ) {
      return invalidInput(`assessments[${i}] is malformed or unknown criterion`, meta);
    }
  }

  const negSeen = new Set<string>();
  for (const g of input.negativeGuardrails) {
    if (
      !NEGATIVE_IDS.includes(g.id) ||
      (g.judgment !== "not_worsened" &&
        g.judgment !== "worsened" &&
        g.judgment !== "unknown")
    ) {
      return invalidInput("negativeGuardrails contain invalid id or judgment", meta);
    }
    if (negSeen.has(g.id)) {
      return invalidInput("duplicate negative guardrail id", meta);
    }
    negSeen.add(g.id);
  }
  if (negSeen.size !== 8) {
    return invalidInput("negativeGuardrails must include each of the 8 ids once", meta);
  }

  const posSeen = new Set<string>();
  for (const g of input.positiveGuardrails) {
    if (
      !POSITIVE_IDS.includes(g.id) ||
      (g.judgment !== "improved" &&
        g.judgment !== "not_improved" &&
        g.judgment !== "unknown")
    ) {
      return invalidInput("positiveGuardrails contain invalid id or judgment", meta);
    }
    if (posSeen.has(g.id)) {
      return invalidInput("duplicate positive guardrail id", meta);
    }
    posSeen.add(g.id);
  }

  const findings: Finding[] = [];
  const evidenceKinds = input.evidence.map((e) => e.kind);
  const nonEngagement = evidenceKinds.filter((k) => k !== "engagement");
  const engagementOnly =
    nonEngagement.length === 0 && evidenceKinds.length > 0;
  const missingJudgment = input.judgment === undefined;

  let outcome: CallerJudgment = input.judgment ?? "inconclusive";
  let judgmentConflict = false;

  if (missingJudgment) {
    findings.push({
      code: "MISSING_JUDGMENT",
      status: "unknown",
      path: "judgment",
      message: "Caller judgment missing; outcome forced to inconclusive",
    });
    outcome = "inconclusive";
  }

  if (engagementOnly) {
    findings.push({
      code: "ENGAGEMENT_ONLY",
      status: "unknown",
      path: "evidence",
      message: "Engagement-only evidence cannot support a conclusive outcome",
    });
    outcome = "inconclusive";
  }

  // Assessment aggregation rules (never aggregate mixed/unknown)
  const statuses = input.assessments.map((a) => a.status);
  const allMet = statuses.length > 0 && statuses.every((s) => s === "met");
  const allUnmet = statuses.length > 0 && statuses.every((s) => s === "unmet");
  const mixedOrUnknown =
    statuses.some((s) => s === "unknown") ||
    (statuses.some((s) => s === "met") && statuses.some((s) => s === "unmet"));

  if (mixedOrUnknown && statuses.length > 0) {
    findings.push({
      code: "MIXED_ASSESSMENTS",
      status: "unknown",
      path: "assessments",
      message: "Mixed or unknown assessments never aggregate",
    });
  }

  if (
    !missingJudgment &&
    !engagementOnly &&
    input.judgment === "changed" &&
    allUnmet
  ) {
    judgmentConflict = true;
    findings.push({
      code: "JUDGMENT_CONFLICT",
      status: "fail",
      path: "judgment",
      message: "changed conflicts when every canonical assessment is unmet",
    });
    outcome = "inconclusive";
  }

  if (
    !missingJudgment &&
    !engagementOnly &&
    input.judgment === "not_changed" &&
    allMet
  ) {
    judgmentConflict = true;
    findings.push({
      code: "JUDGMENT_CONFLICT",
      status: "fail",
      path: "judgment",
      message: "not_changed conflicts when every canonical assessment is met",
    });
    outcome = "inconclusive";
  }

  const anyWorsened = input.negativeGuardrails.some(
    (g) => g.judgment === "worsened",
  );
  if (anyWorsened) {
    findings.push({
      code: "GUARDRAIL_WORSENED",
      status: "fail",
      path: "negativeGuardrails",
      message: "At least one negative guardrail worsened",
    });
  }

  const posJudgments = input.positiveGuardrails.map((g) => g.judgment);
  let positivesImproved: boolean | null = null;
  if (posJudgments.every((j) => j === "improved")) positivesImproved = true;
  else if (posJudgments.every((j) => j === "not_improved"))
    positivesImproved = false;
  else positivesImproved = null;

  // successful: true only when changed, no conflict, no worsened, positives not failing
  let successful: boolean | null = null;
  if (outcome === "inconclusive" || judgmentConflict) {
    successful = null;
  } else if (outcome === "changed") {
    successful = !anyWorsened && positivesImproved !== false;
  } else if (outcome === "not_changed") {
    successful = false;
  }

  // Sort assessments by canonical criterion order
  const order = expectedCriteria.map((c) => c.id);
  const assessments = [...input.assessments].sort(
    (a, b) => order.indexOf(a.criterionId) - order.indexOf(b.criterionId),
  );

  const negOrdered = [...input.negativeGuardrails].sort(
    (a, b) => NEGATIVE_IDS.indexOf(a.id) - NEGATIVE_IDS.indexOf(b.id),
  );
  const posOrdered = [...input.positiveGuardrails].sort(
    (a, b) => POSITIVE_IDS.indexOf(a.id) - POSITIVE_IDS.indexOf(b.id),
  );

  let route: Route = null;
  if (outcome === "changed" || outcome === "not_changed" || outcome === "inconclusive") {
    // Always provide route for conclusive branches; null only if we decide otherwise.
    // Spec: return route branch | null — provide route whenever outcome is determined.
    route = routeFor(outcome);
  }

  // When successful is clearly false due to worsened on changed, still route changed
  void allMet;

  return okResult(
    {
      outcome,
      trace: {
        transitionId: input.transitionId,
        evidenceKinds: [...evidenceKinds].sort(),
        assessments,
        judgmentConflict,
        engagementOnly,
        missingJudgment,
      },
      quality: {
        negativeGuardrails: negOrdered,
        positiveGuardrails: posOrdered,
        anyWorsened,
        positivesImproved,
      },
      successful,
      route,
      findings: sortFindings(findings),
    },
    meta,
  );
}
