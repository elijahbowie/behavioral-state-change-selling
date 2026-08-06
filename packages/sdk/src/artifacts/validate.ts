import {
  ACTION_LADDER_STEPS,
  OPERATIONAL_SPINE_ROWS,
} from "../constants/canonical.js";
import { MANIFEST } from "../manifest/loadManifest.js";
import type {
  ArtifactDraft,
  CompleteArtifact,
  ReferenceIndexItem,
} from "../types/artifact.js";
import {
  ARTIFACT_KINDS,
  requiredAttestationsFor,
  type ArtifactData,
} from "../types/artifact-data.js";
import type {
  ArtifactId,
  ArtifactKind,
  AttestationCode,
  AttestationValue,
  Finding,
  Issue,
  KebabId,
} from "../types/common.js";
import { asKebabId } from "../types/common.js";
import { normalizeUniqueKeys } from "../utils/normalize.js";

const KNOWN_KINDS = new Set<string>(ARTIFACT_KINDS);

const SCHEMA_BY_KIND = new Map(
  MANIFEST.artifactSchemas.map((s) => [s.kind, s] as const),
);

export type DesignValidation = {
  issues: Issue[];
  findings: Finding[];
  missingPaths: string[];
  normalized: ArtifactDraft;
  structurallyComplete: boolean;
  hardAttestationsMet: boolean;
  refsResolved: boolean;
  completeArtifact: CompleteArtifact | null;
  readiness: boolean;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function pathJoin(base: string, key: string): string {
  return base ? `${base}.${key}` : key;
}

function collectUnknownKeys(
  data: Record<string, unknown>,
  allowed: readonly string[],
  basePath: string,
  issues: Issue[],
): void {
  const allow = new Set(allowed);
  for (const key of Object.keys(data).sort()) {
    if (!allow.has(key)) {
      issues.push({
        path: pathJoin(basePath, key),
        message: `Unknown key "${key}"`,
        code: "UNKNOWN_KEY",
      });
    }
  }
}

function requireStringField(
  data: Record<string, unknown>,
  key: string,
  basePath: string,
  missing: string[],
  issues: Issue[],
): string | undefined {
  if (!(key in data)) {
    missing.push(pathJoin(basePath, key));
    return undefined;
  }
  const v = data[key];
  if (!isNonEmptyString(v)) {
    issues.push({
      path: pathJoin(basePath, key),
      message: "Expected non-empty string",
      code: "INVALID_FIELD",
    });
    return undefined;
  }
  return v;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolveRefs(
  draft: ArtifactDraft,
  index: readonly ReferenceIndexItem[] | undefined,
  findings: Finding[],
): boolean {
  const refs: { path: string; id: string }[] = [];
  if (draft.invariantPropositionRef !== undefined) {
    refs.push({
      path: "invariantPropositionRef",
      id: draft.invariantPropositionRef,
    });
  }
  const data = draft.data as Record<string, unknown>;
  if (typeof data["nextContainerRef"] === "string") {
    refs.push({ path: "data.nextContainerRef", id: data["nextContainerRef"] });
  }
  if (typeof data["containerRef"] === "string") {
    refs.push({ path: "data.containerRef", id: data["containerRef"] });
  }
  if (isPlainObject(data["typedRefs"])) {
    for (const key of Object.keys(data["typedRefs"]).sort()) {
      const v = data["typedRefs"][key];
      if (typeof v === "string") {
        refs.push({ path: `data.typedRefs.${key}`, id: v });
      }
    }
  }

  if (refs.length === 0) return true;

  if (index === undefined || index.length === 0) {
    for (const r of refs) {
      findings.push({
        code: "UNRESOLVED_REFERENCE",
        status: "fail",
        path: r.path,
        message: `Reference ${r.id} has no index entry`,
        artifactId: draft.id,
      });
    }
    return false;
  }

  const byId = new Map<string, (typeof index)[number]>(
    index.map((item) => [item.id as string, item]),
  );
  let ok = true;
  for (const r of refs) {
    if (!byId.has(r.id)) {
      ok = false;
      findings.push({
        code: "UNRESOLVED_REFERENCE",
        status: "fail",
        path: r.path,
        message: `Unresolved reference ${r.id}`,
        artifactId: draft.id,
      });
    }
  }
  return ok;
}

function deriveAttestations(
  kind: ArtifactKind,
  data: Record<string, unknown>,
  hasInvariantRef: boolean,
  structuralComplete: boolean,
  caller: Partial<Record<AttestationCode, AttestationValue>> | undefined,
): Partial<Record<AttestationCode, AttestationValue>> {
  const derived: Partial<Record<AttestationCode, AttestationValue>> = {
    ...(caller ?? {}),
  };
  const setIfAbsent = (code: AttestationCode, value: AttestationValue) => {
    if (derived[code] === undefined) derived[code] = value;
  };

  setIfAbsent("STRUCTURAL_COMPLETE", structuralComplete ? "met" : "unmet");

  if (kind === "behavior-specification") {
    setIfAbsent(
      "ONE_OBSERVABLE_NEXT_ACTION",
      isNonEmptyString(data["observableNextAction"]) ? "met" : "unmet",
    );
  }
  if (kind === "container-brief") {
    const fields = data["fields"];
    setIfAbsent(
      "ONE_PRIMARY_STATE_TRANSITION",
      isPlainObject(fields) &&
        isNonEmptyString(fields["primaryStateTransition"])
        ? "met"
        : "unmet",
    );
  }
  if (kind === "individual-asset-brief") {
    setIfAbsent(
      "ONE_BEHAVIOR_REQUEST",
      isNonEmptyString(data["action"]) ? "met" : "unmet",
    );
  }
  if (
    kind === "campaign-brief" ||
    kind === "container-brief" ||
    kind === "individual-asset-brief" ||
    kind === "state-packet" ||
    kind === "commercial-transition"
  ) {
    // Absence is continuity-unknown (not a hard structural fail).
    setIfAbsent(
      "INVARIANT_PROPOSITION_REF",
      hasInvariantRef ? "met" : "unknown",
    );
  }
  if (kind === "decision-unit") {
    const members = data["members"];
    const n = Array.isArray(members) ? members.length : 0;
    setIfAbsent("DECISION_UNIT_BOUNDS", n >= 1 && n <= 50 ? "met" : "unmet");
  }
  if (kind === "value-construction") {
    const opts = data["comparableOptions"];
    const n = Array.isArray(opts) ? opts.length : 0;
    setIfAbsent(
      "COMPARABLE_OPTIONS_BOUNDS",
      n >= 2 && n <= 50 ? "met" : "unmet",
    );
  }
  if (kind === "operational-spine") {
    setIfAbsent(
      "CANONICAL_SPINE",
      deepEqual(data["rows"], OPERATIONAL_SPINE_ROWS) ? "met" : "unmet",
    );
  }
  if (kind === "action-ladder") {
    setIfAbsent(
      "CANONICAL_LADDER",
      deepEqual(data["steps"], ACTION_LADDER_STEPS) ? "met" : "unmet",
    );
  }
  if (kind === "campaign-brief") {
    const cmu = data["causalModelUpdating"];
    const ok =
      isPlainObject(cmu) &&
      (cmu["policy"] === "not-applicable" ||
        (cmu["policy"] === "required" &&
          isNonEmptyString(cmu["prediction"]) &&
          isNonEmptyString(cmu["diagnosticObservation"]) &&
          isNonEmptyString(cmu["discrepancy"]) &&
          isNonEmptyString(cmu["betterCausalModel"]) &&
          isNonEmptyString(cmu["applicationMethod"])));
    setIfAbsent("CAUSAL_MODEL_POLICY", ok ? "met" : "unmet");
  }
  if (kind === "state-packet") {
    const fields = [
      "recognized",
      "modelAcceptedOrTested",
      "evidenceObserved",
      "actionCompleted",
      "remainingBarrier",
      "nextContainerJob",
    ];
    const present = fields.filter((f) => isNonEmptyString(data[f])).length;
    setIfAbsent(
      "STATE_PACKET_SIX_FIELDS",
      present === 6 ? "met" : "unknown",
    );
  }
  return derived;
}

function validateNestedStrings(
  obj: Record<string, unknown>,
  keys: readonly string[],
  basePath: string,
  missing: string[],
  issues: Issue[],
): void {
  collectUnknownKeys(obj, keys, basePath, issues);
  for (const k of keys) requireStringField(obj, k, basePath, missing, issues);
}

function validateKindShape(
  kind: ArtifactKind,
  data: Record<string, unknown>,
  artifactId: KebabId,
  issues: Issue[],
  findings: Finding[],
  missing: string[],
): void {
  const schema = SCHEMA_BY_KIND.get(kind);
  if (schema) {
    collectUnknownKeys(
      data,
      schema.fields.map((f) => f.path),
      "data",
      issues,
    );
  }

  switch (kind) {
    case "behavior-specification": {
      for (const k of [
        "personOrGroup",
        "situation",
        "statusQuoBehavior",
        "observableNextAction",
        "contextTimeframe",
        "immediatePayoff",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      // Singular: must be a string, not an array
      if ("observableNextAction" in data && Array.isArray(data["observableNextAction"])) {
        issues.push({
          path: "data.observableNextAction",
          message: "Exactly one observable next action (string), not an array",
          code: "SINGULAR_RULE",
        });
        findings.push({
          code: "SINGULAR_RULE",
          status: "fail",
          path: "data.observableNextAction",
          message: "Exactly one observable next action required",
          artifactId,
        });
      }
      break;
    }
    case "decision-unit": {
      if (!("members" in data)) missing.push("data.members");
      else if (!Array.isArray(data["members"])) {
        issues.push({
          path: "data.members",
          message: "Expected array",
          code: "INVALID_FIELD",
        });
      } else {
        const members = data["members"] as unknown[];
        if (members.length < 1 || members.length > 50) {
          findings.push({
            code: "INVALID_FIELD",
            status: "fail",
            path: "data.members",
            message: "decision-unit requires 1–50 members",
            artifactId,
          });
        }
        for (let i = 0; i < members.length; i++) {
          const m = members[i];
          if (!isPlainObject(m)) {
            issues.push({
              path: `data.members[${i}]`,
              message: "Expected object",
              code: "INVALID_FIELD",
            });
            continue;
          }
          validateNestedStrings(
            m,
            ["role", "requiredStateChange"],
            `data.members[${i}]`,
            missing,
            issues,
          );
        }
      }
      break;
    }
    case "state-flip-design-unit": {
      for (const k of [
        "currentStateSignature",
        "targetStateDefinition",
        "blockingMechanism",
        "stateFlipMechanism",
        "intervention",
        "transitionTest",
        "routingRule",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      break;
    }
    case "invariant-proposition": {
      for (const k of [
        "personOrGroup",
        "situation",
        "observableProblem",
        "causalMechanism",
        "incompleteExplanation",
        "maintainingMechanism",
        "controllableMechanism",
        "method",
        "outcome",
        "conditions",
        "completeExchange",
        "nextAction",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      break;
    }
    case "operational-spine": {
      if (!("rows" in data)) return;
      if (!deepEqual(data["rows"], OPERATIONAL_SPINE_ROWS)) {
        issues.push({
          path: "data.rows",
          message: "Callers cannot replace compiler-owned operational-spine",
          code: "CANONICAL_LITERAL_OVERRIDE",
        });
        findings.push({
          code: "CANONICAL_LITERAL_OVERRIDE",
          status: "fail",
          path: "data.rows",
          message: "operational-spine rows are immutable",
          artifactId,
        });
      }
      break;
    }
    case "action-ladder": {
      if (!("steps" in data)) return;
      if (!deepEqual(data["steps"], ACTION_LADDER_STEPS)) {
        issues.push({
          path: "data.steps",
          message: "Callers cannot replace compiler-owned action-ladder",
          code: "CANONICAL_LITERAL_OVERRIDE",
        });
        findings.push({
          code: "CANONICAL_LITERAL_OVERRIDE",
          status: "fail",
          path: "data.steps",
          message: "action-ladder steps are immutable",
          artifactId,
        });
      }
      break;
    }
    case "future-simulation": {
      for (const k of [
        "currentWorkflow",
        "interventionPoint",
        "firstUse",
        "immediateOutput",
        "downstreamConsequence",
        "remainingConstraints",
        "firstSuccessMarker",
        "effortTradeoffs",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      break;
    }
    case "value-construction": {
      for (const k of [
        "valuedOutcome",
        "statusQuoCostsAdvantages",
        "completeExchange",
        "buyerCalculationMethod",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      if (!("benefitDimensions" in data)) missing.push("data.benefitDimensions");
      else if (!isPlainObject(data["benefitDimensions"])) {
        issues.push({
          path: "data.benefitDimensions",
          message: "Expected object",
          code: "INVALID_FIELD",
        });
      } else {
        validateNestedStrings(
          data["benefitDimensions"],
          [
            "directResult",
            "avoidedLoss",
            "time",
            "capability",
            "confidence",
            "strategicOptionValue",
          ],
          "data.benefitDimensions",
          missing,
          issues,
        );
      }
      if (!("comparableOptions" in data)) missing.push("data.comparableOptions");
      else if (!Array.isArray(data["comparableOptions"])) {
        issues.push({
          path: "data.comparableOptions",
          message: "Expected array",
          code: "INVALID_FIELD",
        });
      } else {
        const opts = data["comparableOptions"] as unknown[];
        if (opts.length < 2 || opts.length > 50) {
          findings.push({
            code: "INVALID_FIELD",
            status: "fail",
            path: "data.comparableOptions",
            message: "comparableOptions requires 2–50 entries",
            artifactId,
          });
        }
        const rawKeys: string[] = [];
        for (let i = 0; i < opts.length; i++) {
          const o = opts[i];
          if (!isPlainObject(o)) {
            issues.push({
              path: `data.comparableOptions[${i}]`,
              message: "Expected object",
              code: "INVALID_FIELD",
            });
            continue;
          }
          collectUnknownKeys(
            o,
            ["key", "label", "notes"],
            `data.comparableOptions[${i}]`,
            issues,
          );
          const key = requireStringField(
            o,
            "key",
            `data.comparableOptions[${i}]`,
            missing,
            issues,
          );
          requireStringField(
            o,
            "label",
            `data.comparableOptions[${i}]`,
            missing,
            issues,
          );
          if (key !== undefined) rawKeys.push(key);
        }
        if (rawKeys.length > 0) {
          const norm = normalizeUniqueKeys(rawKeys);
          if (!norm.ok) {
            issues.push({
              path: "data.comparableOptions",
              message: `Normalized key collision: "${norm.collision.key}"`,
              code: "CRITERION_COLLISION",
            });
            findings.push({
              code: "CRITERION_COLLISION",
              status: "fail",
              path: "data.comparableOptions",
              message: `Key collision on "${norm.collision.key}"`,
              artifactId,
            });
          } else {
            // Sort by Unicode code point of normalized keys; rewrite keys.
            data["comparableOptions"] = norm.order.map((idx, sortedIdx) => {
              const o = opts[idx] as Record<string, unknown>;
              return { ...o, key: norm.keys[sortedIdx]! };
            });
          }
        }
      }
      break;
    }
    case "commercial-transition": {
      for (const k of [
        "diagnosedPattern",
        "mechanism",
        "implementationGap",
        "offerVehicle",
        "fitNonFit",
        "exchange",
        "nextAction",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      if (!("componentToBarrierMappings" in data)) {
        missing.push("data.componentToBarrierMappings");
      } else if (!Array.isArray(data["componentToBarrierMappings"])) {
        issues.push({
          path: "data.componentToBarrierMappings",
          message: "Expected array",
          code: "INVALID_FIELD",
        });
      }
      break;
    }
    case "state-packet": {
      for (const k of [
        "recognized",
        "modelAcceptedOrTested",
        "evidenceObserved",
        "actionCompleted",
        "remainingBarrier",
        "nextContainerJob",
      ]) {
        if (k in data && data[k] !== undefined && !isNonEmptyString(data[k])) {
          issues.push({
            path: `data.${k}`,
            message: "Expected non-empty string when provided",
            code: "INVALID_FIELD",
          });
        }
      }
      break;
    }
    case "decision-environment": {
      if (!("answers" in data)) missing.push("data.answers");
      else if (!Array.isArray(data["answers"]) || data["answers"].length !== 12) {
        issues.push({
          path: "data.answers",
          message: "Expected exactly 12 answer strings",
          code: "INVALID_FIELD",
        });
      } else {
        for (let i = 0; i < 12; i++) {
          if (!isNonEmptyString((data["answers"] as unknown[])[i])) {
            issues.push({
              path: `data.answers[${i}]`,
              message: "Expected non-empty string",
              code: "INVALID_FIELD",
            });
          }
        }
      }
      break;
    }
    case "experiment": {
      for (const k of [
        "audience",
        "targetBehavior",
        "blockingStateMechanism",
        "interventionMechanism",
        "intervention",
        "proximalMeasure",
        "commercialOutcome",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      const expected = [
        "diagnostic",
        "mechanism",
        "execution",
        "routing",
        "outcome",
      ];
      if (!("tests" in data)) missing.push("data.tests");
      else if (!deepEqual(data["tests"], expected)) {
        issues.push({
          path: "data.tests",
          message: "tests must be the five ordered canonical values",
          code: "INVALID_FIELD",
        });
      }
      break;
    }
    case "state-flip-brief": {
      if (!("fields" in data)) missing.push("data.fields");
      else if (!isPlainObject(data["fields"])) {
        issues.push({
          path: "data.fields",
          message: "Expected object",
          code: "INVALID_FIELD",
        });
      } else {
        validateNestedStrings(
          data["fields"],
          [
            "currentState",
            "currentStateEvidence",
            "targetState",
            "dominantBarrier",
            "stateFlipMechanism",
            "intervention",
            "container",
            "transitionTest",
            "failureInterpretation",
            "routingRule",
          ],
          "data.fields",
          missing,
          issues,
        );
      }
      break;
    }
    case "campaign-brief": {
      if (!("placeholders" in data)) missing.push("data.placeholders");
      else if (!isPlainObject(data["placeholders"])) {
        issues.push({
          path: "data.placeholders",
          message: "Expected object",
          code: "INVALID_FIELD",
        });
      } else {
        validateNestedStrings(
          data["placeholders"],
          [
            "personOrGroup",
            "situation",
            "statusQuoBehavior",
            "dominantBarrierAndMechanism",
            "observableTargetBehavior",
            "recognitionPlan",
            "significancePlan",
            "futureConcretePlan",
            "uncertaintyResolution",
            "riskReduction",
            "frictionRemoval",
            "promptPlan",
            "reinforcementPlan",
            "proximalBehaviorSignal",
            "commercialOrAdoptionOutcome",
          ],
          "data.placeholders",
          missing,
          issues,
        );
      }
      if (!("causalModelUpdating" in data)) {
        missing.push("data.causalModelUpdating");
      }
      break;
    }
    case "container-brief": {
      if (!("fields" in data)) missing.push("data.fields");
      else if (!isPlainObject(data["fields"])) {
        issues.push({
          path: "data.fields",
          message: "Expected object",
          code: "INVALID_FIELD",
        });
      } else {
        validateNestedStrings(
          data["fields"],
          [
            "container",
            "classification",
            "entryState",
            "exitState",
            "primaryStateFlipMechanism",
            "audienceBehaviorInside",
            "causalProposition",
            "primaryStateTransition",
            "evidenceOrProof",
            "frictionRemoval",
            "prompt",
            "reinforcement",
            "transitionTest",
            "handoff",
          ],
          "data.fields",
          missing,
          issues,
        );
        if (
          "primaryStateTransition" in data["fields"] &&
          Array.isArray(data["fields"]["primaryStateTransition"])
        ) {
          issues.push({
            path: "data.fields.primaryStateTransition",
            message: "Exactly one primary state transition (string)",
            code: "SINGULAR_RULE",
          });
        }
      }
      if ("typedRefs" in data && data["typedRefs"] !== undefined) {
        if (!isPlainObject(data["typedRefs"])) {
          issues.push({
            path: "data.typedRefs",
            message: "Expected object",
            code: "INVALID_FIELD",
          });
        } else {
          collectUnknownKeys(
            data["typedRefs"],
            [
              "behaviorSpecificationRef",
              "stateFlipBriefRef",
              "invariantPropositionRef",
            ],
            "data.typedRefs",
            issues,
          );
        }
      }
      break;
    }
    case "individual-asset-brief": {
      for (const k of [
        "audienceBlocker",
        "currentState",
        "targetState",
        "mechanism",
        "execution",
        "proof",
        "action",
        "handoff",
        "measurement",
      ]) {
        requireStringField(data, k, "data", missing, issues);
      }
      if ("action" in data && Array.isArray(data["action"])) {
        issues.push({
          path: "data.action",
          message: "Exactly one behavior (string), not an array",
          code: "SINGULAR_RULE",
        });
        findings.push({
          code: "SINGULAR_RULE",
          status: "fail",
          path: "data.action",
          message: "Exactly one behavior required",
          artifactId,
        });
      }
      break;
    }
    default: {
      const _exhaustive: never = kind;
      void _exhaustive;
    }
  }
}

export function validateDraft(
  input: unknown,
  index?: readonly ReferenceIndexItem[],
): { ok: true; validation: DesignValidation } | { ok: false; issues: Issue[] } {
  const issues: Issue[] = [];
  if (!isPlainObject(input)) {
    return {
      ok: false,
      issues: [
        { path: "", message: "Draft must be an object", code: "INVALID_FIELD" },
      ],
    };
  }

  collectUnknownKeys(
    input,
    ["id", "kind", "invariantPropositionRef", "data", "attestations"],
    "",
    issues,
  );

  if (typeof input["id"] !== "string" || asKebabId(input["id"]) === null) {
    issues.push({
      path: "id",
      message: "id must be a kebab-case identifier",
      code: "INVALID_FIELD",
    });
  }
  if (typeof input["kind"] !== "string" || !KNOWN_KINDS.has(input["kind"])) {
    issues.push({
      path: "kind",
      message: "kind must be one of the 16 artifact kinds",
      code: "INVALID_FIELD",
    });
  }
  if (
    "invariantPropositionRef" in input &&
    input["invariantPropositionRef"] !== undefined &&
    (typeof input["invariantPropositionRef"] !== "string" ||
      asKebabId(input["invariantPropositionRef"]) === null)
  ) {
    issues.push({
      path: "invariantPropositionRef",
      message: "Must be a kebab-case artifact id",
      code: "INVALID_FIELD",
    });
  }
  if (!isPlainObject(input["data"])) {
    issues.push({
      path: "data",
      message: "data must be an object",
      code: "INVALID_FIELD",
    });
  }
  if (
    "attestations" in input &&
    input["attestations"] !== undefined &&
    !isPlainObject(input["attestations"])
  ) {
    issues.push({
      path: "attestations",
      message: "attestations must be an object",
      code: "INVALID_FIELD",
    });
  }

  if (
    typeof input["id"] !== "string" ||
    asKebabId(input["id"]) === null ||
    typeof input["kind"] !== "string" ||
    !KNOWN_KINDS.has(input["kind"]) ||
    !isPlainObject(input["data"]) ||
    issues.some((i) => i.code === "UNKNOWN_KEY")
  ) {
    return { ok: false, issues };
  }

  const id = asKebabId(input["id"])!;
  const kind = input["kind"] as ArtifactKind;
  let data = { ...(input["data"] as Record<string, unknown>) };

  if (kind === "operational-spine" && !("rows" in data)) {
    data = { ...data, rows: OPERATIONAL_SPINE_ROWS };
  }
  if (kind === "action-ladder" && !("steps" in data)) {
    data = { ...data, steps: ACTION_LADDER_STEPS };
  }
  if (kind === "experiment" && !("tests" in data)) {
    data = {
      ...data,
      tests: ["diagnostic", "mechanism", "execution", "routing", "outcome"],
    };
  }

  const findings: Finding[] = [];
  const missing: string[] = [];
  validateKindShape(kind, data, id, issues, findings, missing);

  const hardIssues = issues.filter(
    (i) =>
      i.code === "UNKNOWN_KEY" ||
      i.code === "INVALID_FIELD" ||
      i.code === "CANONICAL_LITERAL_OVERRIDE" ||
      i.code === "CRITERION_COLLISION" ||
      i.code === "SINGULAR_RULE",
  );
  if (hardIssues.length > 0) {
    return { ok: false, issues: hardIssues };
  }

  for (const path of missing) {
    findings.push({
      code: "MISSING_FIELD",
      status: "unknown",
      path,
      message: `Missing field ${path}`,
      artifactId: id,
    });
  }

  const typedInv =
    isPlainObject(data["typedRefs"]) &&
    typeof data["typedRefs"]["invariantPropositionRef"] === "string";
  const hasInvariantRef =
    typeof input["invariantPropositionRef"] === "string" || typedInv;

  const structurallyComplete =
    kind === "state-packet" ? true : missing.length === 0;

  const callerAtt = isPlainObject(input["attestations"])
    ? (input["attestations"] as Partial<
        Record<AttestationCode, AttestationValue>
      >)
    : undefined;

  const attestations = deriveAttestations(
    kind,
    data,
    hasInvariantRef,
    structurallyComplete,
    callerAtt,
  );

  for (const code of requiredAttestationsFor(kind)) {
    const v = attestations[code];
    if (v === "unmet") {
      findings.push({
        code: "ATTESTATION_UNMET",
        status: "fail",
        path: `attestations.${code}`,
        message: `Hard attestation ${code} is unmet`,
        artifactId: id,
      });
    } else if (v === "unknown" || v === undefined) {
      findings.push({
        code: "ATTESTATION_UNKNOWN",
        status: "unknown",
        path: `attestations.${code}`,
        message: `Hard attestation ${code} is unknown`,
        artifactId: id,
      });
    }
  }

  const draftBase: ArtifactDraft = {
    id,
    kind,
    data: data as ArtifactDraft["data"],
  };
  if (typeof input["invariantPropositionRef"] === "string") {
    draftBase.invariantPropositionRef = input[
      "invariantPropositionRef"
    ] as ArtifactId;
  }
  if (Object.keys(attestations).length > 0) {
    draftBase.attestations = attestations;
  }

  const refsResolved = resolveRefs(draftBase, index, findings);
  const hardAttestationsMet = requiredAttestationsFor(kind).every(
    (c) => attestations[c] === "met",
  );
  const readiness =
    structurallyComplete && hardAttestationsMet && refsResolved;

  let completeArtifact: CompleteArtifact | null = null;
  if (readiness) {
    const required = requiredAttestationsFor(kind);
    const metAtt = {} as Record<string, "met">;
    for (const c of required) metAtt[c] = "met";
    const complete: CompleteArtifact = {
      id,
      kind,
      data: data as ArtifactData[typeof kind],
      attestations: metAtt as CompleteArtifact["attestations"],
    };
    if (draftBase.invariantPropositionRef !== undefined) {
      complete.invariantPropositionRef = draftBase.invariantPropositionRef;
    }
    completeArtifact = complete;
  }

  return {
    ok: true,
    validation: {
      issues: [],
      findings,
      missingPaths: [...missing].sort(),
      normalized: draftBase,
      structurallyComplete,
      hardAttestationsMet,
      refsResolved,
      completeArtifact,
      readiness,
    },
  };
}
