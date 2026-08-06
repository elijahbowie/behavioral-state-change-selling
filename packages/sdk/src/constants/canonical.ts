import { METHODOLOGY_VERSION as GENERATED_METHODOLOGY_VERSION } from "../generated/manifest-meta.js";
import { MANIFEST } from "../manifest/loadManifest.js";
import type { BarrierStateId, QuestionId, TransitionId } from "../types/common.js";
import type { LadderStep, SpineRow } from "../types/artifact-data.js";

export const METHODOLOGY_VERSION = GENERATED_METHODOLOGY_VERSION;

export const QUESTION_IDS = [
  "Q1",
  "Q2",
  "Q3",
  "Q4",
  "Q5",
  "Q6",
  "Q7",
  "Q8",
  "Q9",
] as const satisfies readonly QuestionId[];

/** Q1–Q8: barrier on `no`. Q9: unreinforced on `yes`. */
export const DIAGNOSTIC_BARRIER_ON_NO: Readonly<
  Record<Exclude<QuestionId, "Q9">, BarrierStateId>
> = {
  Q1: "unaware",
  Q2: "unconcerned",
  Q3: "misattributing",
  Q4: "unconvinced",
  Q5: "uncertain",
  Q6: "constrained",
  Q7: "uncoordinated",
  Q8: "unprompted",
};

export const BARRIER_STATE_IDS = [
  "unaware",
  "unconcerned",
  "misattributing",
  "unconvinced",
  "uncertain",
  "constrained",
  "uncoordinated",
  "unprompted",
  "unreinforced",
] as const satisfies readonly BarrierStateId[];

export const TRANSITION_IDS = [
  "unaware-to-recognizing",
  "unconcerned-to-prioritized",
  "misattributing-to-updated",
  "unconvinced-to-confident",
  "uncertain-to-risk-acceptable",
  "constrained-to-enabled",
  "uncoordinated-to-aligned",
  "unprompted-to-acting",
  "unreinforced-to-adopted",
] as const satisfies readonly TransitionId[];

export type TransitionEvidenceCriterion = {
  id: string;
  description: string;
};

export const TRANSITION_EVIDENCE: Readonly<
  Record<TransitionId, readonly TransitionEvidenceCriterion[]>
> = {
  "unaware-to-recognizing": [
    { id: "select-situation", description: "Select the relevant situation" },
    { id: "name-pattern", description: "Name the pattern in their own words" },
    {
      id: "identify-examples",
      description: "Identify examples from their experience",
    },
    { id: "begin-diagnostic", description: "Begin a diagnostic" },
    {
      id: "distinguish-alternatives",
      description: "Distinguish the pattern from alternatives",
    },
  ],
  "unconcerned-to-prioritized": [
    { id: "invest-diagnosis", description: "Invests time in diagnosis" },
    { id: "calculate-consequence", description: "Calculates the consequence" },
    { id: "raise-ranking", description: "Moves the issue higher in a ranking" },
    {
      id: "allocate-attention",
      description: "Allocates attention or resources",
    },
    { id: "invite-stakeholder", description: "Invites another stakeholder" },
  ],
  "misattributing-to-updated": [
    {
      id: "different-prediction",
      description: "Makes a different prediction on a new case",
    },
    {
      id: "explain-mechanism",
      description: "Explain the mechanism in their own words",
    },
    {
      id: "use-model",
      description: "Uses the updated model to interpret evidence",
    },
  ],
  "unconvinced-to-confident": [
    {
      id: "accept-test",
      description: "Accepts a test or narrows the unresolved claim",
    },
    {
      id: "narrow-objection",
      description: "Objection narrows or next-step confidence rises",
    },
  ],
  "uncertain-to-risk-acceptable": [
    {
      id: "bounded-residual",
      description: "Identifies bounded residual risk and proceeds",
    },
  ],
  "constrained-to-enabled": [
    {
      id: "complete-lower-effort",
      description: "Completes the action with lower effort or abandonment",
    },
  ],
  "uncoordinated-to-aligned": [
    {
      id: "agree-criteria-roles",
      description: "Group agrees on criteria, roles, and decision process",
    },
  ],
  "unprompted-to-acting": [
    {
      id: "begin-in-window",
      description: "Action begins in the intended context and window",
    },
  ],
  "unreinforced-to-adopted": [
    {
      id: "first-value-repeat",
      description: "First value and repeated use occur",
    },
  ],
};

/** Compiler-owned spine — from generated manifest (not caller-replaceable). */
export const OPERATIONAL_SPINE_ROWS = MANIFEST.spine as unknown as readonly [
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

/** Compiler-owned ladder — from generated manifest (not caller-replaceable). */
export const ACTION_LADDER_STEPS = MANIFEST.ladder as unknown as readonly [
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

/** Derived artifact:<kind> → owning source section numbers. */
export const ARTIFACT_SOURCE_SECTIONS: Readonly<
  Record<string, readonly number[]>
> = {
  "artifact:state-flip-design-unit": [2],
  "artifact:behavior-specification": [6],
  "artifact:decision-unit": [7, 8],
  "artifact:invariant-proposition": [21],
  // Operational spine is Part VIII (between §21 and §22); expose via §21–24 set.
  "artifact:operational-spine": [21, 22],
  "artifact:future-simulation": [22],
  "artifact:value-construction": [23],
  "artifact:action-ladder": [24],
  "artifact:commercial-transition": [35],
  "artifact:state-packet": [36],
  "artifact:decision-environment": [37],
  "artifact:experiment": [39],
  "artifact:state-flip-brief": [41],
  "artifact:campaign-brief": [42],
  "artifact:container-brief": [43],
  "artifact:individual-asset-brief": [44],
};

/** Sections 2, 6–8, 21–24, 35–39, 41–44 as applicable. */
export const DERIVED_ARTIFACT_SECTION_SET = new Set<number>([
  2, 6, 7, 8, 21, 22, 23, 24, 35, 36, 37, 38, 39, 41, 42, 43, 44,
]);
