import type { ArtifactId, ArtifactKind, AttestationCode } from "./common.js";
import type {
  ManifestLadderStep,
  ManifestSpineRow,
} from "../manifest/types.js";

export type SpineRow = ManifestSpineRow;
export type LadderStep = ManifestLadderStep;

export type DecisionUnitMember = {
  role: string;
  requiredStateChange: string;
};

export type BenefitDimensions = {
  directResult: string;
  avoidedLoss: string;
  time: string;
  capability: string;
  confidence: string;
  strategicOptionValue: string;
};

export type ComparableOption = {
  key: string;
  label: string;
  notes?: string;
};

export type ComponentBarrierMapping = {
  component: string;
  barrier: string;
};

export type CausalModelUpdating =
  | {
      policy: "required";
      prediction: string;
      diagnosticObservation: string;
      discrepancy: string;
      betterCausalModel: string;
      applicationMethod: string;
    }
  | { policy: "not-applicable" };

/** Aligned with compiler `artifactSchemas` field paths. */
export type BehaviorSpecificationData = {
  personOrGroup: string;
  situation: string;
  statusQuoBehavior: string;
  /** Exactly one observable next action (singular string). */
  observableNextAction: string;
  contextTimeframe: string;
  immediatePayoff: string;
};

export type DecisionUnitData = {
  members: readonly DecisionUnitMember[];
};

export type StateFlipDesignUnitData = {
  currentStateSignature: string;
  targetStateDefinition: string;
  blockingMechanism: string;
  stateFlipMechanism: string;
  intervention: string;
  transitionTest: string;
  routingRule: string;
};

export type InvariantPropositionData = {
  personOrGroup: string;
  situation: string;
  observableProblem: string;
  causalMechanism: string;
  incompleteExplanation: string;
  maintainingMechanism: string;
  controllableMechanism: string;
  method: string;
  outcome: string;
  conditions: string;
  completeExchange: string;
  nextAction: string;
};

export type OperationalSpineData = {
  rows: readonly [
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
    SpineRow,
  ];
};

export type FutureSimulationData = {
  currentWorkflow: string;
  interventionPoint: string;
  firstUse: string;
  immediateOutput: string;
  downstreamConsequence: string;
  remainingConstraints: string;
  firstSuccessMarker: string;
  effortTradeoffs: string;
};

export type ValueConstructionData = {
  valuedOutcome: string;
  statusQuoCostsAdvantages: string;
  benefitDimensions: BenefitDimensions;
  completeExchange: string;
  comparableOptions: readonly ComparableOption[];
  buyerCalculationMethod: string;
};

export type ActionLadderData = {
  steps: readonly [
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
    LadderStep,
  ];
};

export type CommercialTransitionData = {
  diagnosedPattern: string;
  mechanism: string;
  implementationGap: string;
  offerVehicle: string;
  componentToBarrierMappings: readonly ComponentBarrierMapping[];
  fitNonFit: string;
  exchange: string;
  nextAction: string;
};

export type StatePacketData = {
  recognized?: string;
  modelAcceptedOrTested?: string;
  evidenceObserved?: string;
  actionCompleted?: string;
  remainingBarrier?: string;
  nextContainerJob?: string;
  nextContainerRef?: ArtifactId;
};

export type DecisionEnvironmentData = {
  /** Answers to all twelve source questions, in order. */
  answers: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
};

export type ExperimentData = {
  audience: string;
  targetBehavior: string;
  blockingStateMechanism: string;
  interventionMechanism: string;
  intervention: string;
  proximalMeasure: string;
  commercialOutcome: string;
  tests: readonly [
    "diagnostic",
    "mechanism",
    "execution",
    "routing",
    "outcome",
  ];
};

export type StateFlipBriefFields = {
  currentState: string;
  currentStateEvidence: string;
  targetState: string;
  dominantBarrier: string;
  stateFlipMechanism: string;
  intervention: string;
  container: string;
  transitionTest: string;
  failureInterpretation: string;
  routingRule: string;
};

/**
 * Compiler schema path is opaque `fields` (ten source fields).
 * SDK deepens that object with named keys for design/audit — top-level
 * unknown keys still INVALID_INPUT via artifactSchemas; unknown nested
 * keys under `fields` also INVALID_INPUT.
 */
export type StateFlipBriefData = {
  fields: StateFlipBriefFields;
  containerRef?: ArtifactId;
};

export type CampaignPlaceholders = {
  personOrGroup: string;
  situation: string;
  statusQuoBehavior: string;
  dominantBarrierAndMechanism: string;
  observableTargetBehavior: string;
  recognitionPlan: string;
  significancePlan: string;
  futureConcretePlan: string;
  uncertaintyResolution: string;
  riskReduction: string;
  frictionRemoval: string;
  promptPlan: string;
  reinforcementPlan: string;
  proximalBehaviorSignal: string;
  commercialOrAdoptionOutcome: string;
};

/**
 * Compiler schema path is opaque `placeholders`.
 * SDK deepens with named placeholder keys; unknown nested keys INVALID_INPUT.
 */
export type CampaignBriefData = {
  placeholders: CampaignPlaceholders;
  causalModelUpdating: CausalModelUpdating;
};

export type ContainerBriefFields = {
  container: string;
  classification: string;
  entryState: string;
  exitState: string;
  primaryStateFlipMechanism: string;
  audienceBehaviorInside: string;
  causalProposition: string;
  /** Exactly one primary state transition. */
  primaryStateTransition: string;
  evidenceOrProof: string;
  frictionRemoval: string;
  prompt: string;
  reinforcement: string;
  transitionTest: string;
  handoff: string;
};

/**
 * Compiler schema paths: opaque `fields` + optional `typedRefs`.
 * SDK deepens `fields` with fourteen named keys including singular
 * `primaryStateTransition`; unknown nested keys INVALID_INPUT.
 */
export type ContainerBriefData = {
  fields: ContainerBriefFields;
  typedRefs?: {
    behaviorSpecificationRef?: ArtifactId;
    stateFlipBriefRef?: ArtifactId;
    invariantPropositionRef?: ArtifactId;
  };
};

export type IndividualAssetBriefData = {
  audienceBlocker: string;
  currentState: string;
  targetState: string;
  mechanism: string;
  execution: string;
  proof: string;
  /** Exactly one requested behavior. */
  action: string;
  handoff: string;
  measurement: string;
};

export type ArtifactData = {
  "behavior-specification": BehaviorSpecificationData;
  "decision-unit": DecisionUnitData;
  "state-flip-design-unit": StateFlipDesignUnitData;
  "invariant-proposition": InvariantPropositionData;
  "operational-spine": OperationalSpineData;
  "future-simulation": FutureSimulationData;
  "value-construction": ValueConstructionData;
  "action-ladder": ActionLadderData;
  "commercial-transition": CommercialTransitionData;
  "state-packet": StatePacketData;
  "decision-environment": DecisionEnvironmentData;
  experiment: ExperimentData;
  "state-flip-brief": StateFlipBriefData;
  "campaign-brief": CampaignBriefData;
  "container-brief": ContainerBriefData;
  "individual-asset-brief": IndividualAssetBriefData;
};

export type RequiredAttestationMap = {
  "behavior-specification": "ONE_OBSERVABLE_NEXT_ACTION" | "STRUCTURAL_COMPLETE";
  "decision-unit": "DECISION_UNIT_BOUNDS" | "STRUCTURAL_COMPLETE";
  "state-flip-design-unit": "STRUCTURAL_COMPLETE";
  "invariant-proposition": "STRUCTURAL_COMPLETE";
  "operational-spine": "CANONICAL_SPINE" | "STRUCTURAL_COMPLETE";
  "future-simulation": "STRUCTURAL_COMPLETE";
  "value-construction": "COMPARABLE_OPTIONS_BOUNDS" | "STRUCTURAL_COMPLETE";
  "action-ladder": "CANONICAL_LADDER" | "STRUCTURAL_COMPLETE";
  "commercial-transition":
    | "INVARIANT_PROPOSITION_REF"
    | "STRUCTURAL_COMPLETE";
  "state-packet": "INVARIANT_PROPOSITION_REF";
  "decision-environment": "STRUCTURAL_COMPLETE";
  experiment: "STRUCTURAL_COMPLETE";
  "state-flip-brief": "STRUCTURAL_COMPLETE";
  "campaign-brief":
    | "INVARIANT_PROPOSITION_REF"
    | "CAUSAL_MODEL_POLICY"
    | "STRUCTURAL_COMPLETE";
  "container-brief":
    | "ONE_PRIMARY_STATE_TRANSITION"
    | "INVARIANT_PROPOSITION_REF"
    | "STRUCTURAL_COMPLETE";
  "individual-asset-brief":
    | "ONE_BEHAVIOR_REQUEST"
    | "INVARIANT_PROPOSITION_REF"
    | "STRUCTURAL_COMPLETE";
};

export type RequiredAttestation<K extends ArtifactKind> =
  RequiredAttestationMap[K];

export const ARTIFACT_KINDS = [
  "behavior-specification",
  "decision-unit",
  "state-flip-design-unit",
  "invariant-proposition",
  "operational-spine",
  "future-simulation",
  "value-construction",
  "action-ladder",
  "commercial-transition",
  "state-packet",
  "decision-environment",
  "experiment",
  "state-flip-brief",
  "campaign-brief",
  "container-brief",
  "individual-asset-brief",
] as const satisfies readonly ArtifactKind[];

export const KINDS_REQUIRING_INVARIANT_FOR_AUDIT_READY: readonly ArtifactKind[] =
  [
    "campaign-brief",
    "container-brief",
    "individual-asset-brief",
    "state-packet",
    "commercial-transition",
  ];

export function requiredAttestationsFor(
  kind: ArtifactKind,
): readonly AttestationCode[] {
  switch (kind) {
    case "behavior-specification":
      return ["ONE_OBSERVABLE_NEXT_ACTION", "STRUCTURAL_COMPLETE"];
    case "decision-unit":
      return ["DECISION_UNIT_BOUNDS", "STRUCTURAL_COMPLETE"];
    case "state-flip-design-unit":
      return ["STRUCTURAL_COMPLETE"];
    case "invariant-proposition":
      return ["STRUCTURAL_COMPLETE"];
    case "operational-spine":
      return ["CANONICAL_SPINE", "STRUCTURAL_COMPLETE"];
    case "future-simulation":
      return ["STRUCTURAL_COMPLETE"];
    case "value-construction":
      return ["COMPARABLE_OPTIONS_BOUNDS", "STRUCTURAL_COMPLETE"];
    case "action-ladder":
      return ["CANONICAL_LADDER", "STRUCTURAL_COMPLETE"];
    case "commercial-transition":
      return ["INVARIANT_PROPOSITION_REF", "STRUCTURAL_COMPLETE"];
    case "state-packet":
      return ["INVARIANT_PROPOSITION_REF"];
    case "decision-environment":
      return ["STRUCTURAL_COMPLETE"];
    case "experiment":
      return ["STRUCTURAL_COMPLETE"];
    case "state-flip-brief":
      return ["STRUCTURAL_COMPLETE"];
    case "campaign-brief":
      return [
        "INVARIANT_PROPOSITION_REF",
        "CAUSAL_MODEL_POLICY",
        "STRUCTURAL_COMPLETE",
      ];
    case "container-brief":
      return [
        "ONE_PRIMARY_STATE_TRANSITION",
        "INVARIANT_PROPOSITION_REF",
        "STRUCTURAL_COMPLETE",
      ];
    case "individual-asset-brief":
      return [
        "ONE_BEHAVIOR_REQUEST",
        "INVARIANT_PROPOSITION_REF",
        "STRUCTURAL_COMPLETE",
      ];
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
