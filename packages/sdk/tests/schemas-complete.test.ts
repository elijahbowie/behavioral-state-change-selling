import { describe, it, expect } from "vitest";
import { design } from "../src/operations/design.js";
import { asKebabId } from "../src/types/common.js";
import {
  ACTION_LADDER_STEPS,
  OPERATIONAL_SPINE_ROWS,
} from "../src/constants/canonical.js";
import { ARTIFACT_KINDS } from "../src/types/artifact-data.js";

const id = (s: string) => asKebabId(s)!;

const INV = id("inv-complete-1");
const invIndex = [{ id: INV, kind: "invariant-proposition" as const }];

const twelveAnswers = [
  "a1",
  "a2",
  "a3",
  "a4",
  "a5",
  "a6",
  "a7",
  "a8",
  "a9",
  "a10",
  "a11",
  "a12",
] as const;

const benefitDimensions = {
  directResult: "1",
  avoidedLoss: "2",
  time: "3",
  capability: "4",
  confidence: "5",
  strategicOptionValue: "6",
};

/** Complete happy-path drafts for all 16 writable artifact kinds. */
const completeDrafts: Record<
  (typeof ARTIFACT_KINDS)[number],
  { draft: unknown; referenceIndex?: typeof invIndex }
> = {
  "behavior-specification": {
    draft: {
      id: id("complete-behavior-specification"),
      kind: "behavior-specification",
      data: {
        personOrGroup: "Dept leader",
        situation: "Missed deadlines",
        statusQuoBehavior: "Ask for more effort",
        observableNextAction: "Complete diagnostic",
        contextTimeframe: "This week",
        immediatePayoff: "Visual diagnosis",
      },
    },
  },
  "decision-unit": {
    draft: {
      id: id("complete-decision-unit"),
      kind: "decision-unit",
      data: {
        members: [
          { role: "Buyer", requiredStateChange: "Recognize pattern" },
          { role: "Champion", requiredStateChange: "Prioritize issue" },
        ],
      },
    },
  },
  "state-flip-design-unit": {
    draft: {
      id: id("complete-state-flip-design-unit"),
      kind: "state-flip-design-unit",
      data: {
        currentStateSignature: "Unaware of pattern",
        targetStateDefinition: "Self-recognizing",
        blockingMechanism: "No situational cue",
        stateFlipMechanism: "Symptom clustering",
        intervention: "Classification prompt",
        transitionTest: "Names their pattern",
        routingRule: "Advance to significance",
      },
    },
  },
  "invariant-proposition": {
    draft: {
      id: id("complete-invariant-proposition"),
      kind: "invariant-proposition",
      data: {
        personOrGroup: "Dept leader",
        situation: "Late discovery",
        observableProblem: "Missed deadlines",
        causalMechanism: "Hidden dependencies",
        incompleteExplanation: "People are lazy",
        maintainingMechanism: "Green status until late",
        controllableMechanism: "Early dependency map",
        method: "Workflow diagnostic",
        outcome: "Earlier visibility",
        conditions: "Willing teams",
        completeExchange: "Time and attention",
        nextAction: "Book review",
      },
    },
  },
  "operational-spine": {
    draft: {
      id: id("complete-operational-spine"),
      kind: "operational-spine",
      data: { rows: OPERATIONAL_SPINE_ROWS },
    },
  },
  "future-simulation": {
    draft: {
      id: id("complete-future-simulation"),
      kind: "future-simulation",
      data: {
        currentWorkflow: "Weekly status",
        interventionPoint: "Dependency map step",
        firstUse: "Run diagnostic",
        immediateOutput: "Constraint chart",
        downstreamConsequence: "Replan sprint",
        remainingConstraints: "Staffing limits",
        firstSuccessMarker: "One mapped project",
        effortTradeoffs: "Two hours upfront",
      },
    },
  },
  "value-construction": {
    draft: {
      id: id("complete-value-construction"),
      kind: "value-construction",
      data: {
        valuedOutcome: "Credible commitments",
        statusQuoCostsAdvantages: "Familiar but costly",
        benefitDimensions,
        completeExchange: "Money effort risk",
        comparableOptions: [
          { key: "continue", label: "Continue" },
          { key: "change", label: "Change mechanism" },
        ],
        buyerCalculationMethod: "Rank by net decision value",
      },
    },
  },
  "action-ladder": {
    draft: {
      id: id("complete-action-ladder"),
      kind: "action-ladder",
      data: { steps: ACTION_LADDER_STEPS },
    },
  },
  "commercial-transition": {
    draft: {
      id: id("complete-commercial-transition"),
      kind: "commercial-transition",
      invariantPropositionRef: INV,
      data: {
        diagnosedPattern: "Late discovery",
        mechanism: "Visibility",
        implementationGap: "No map",
        offerVehicle: "Workshop",
        componentToBarrierMappings: [
          { component: "Map", barrier: "unaware" },
        ],
        fitNonFit: "Fit for mid-size teams",
        exchange: "Seven-part exchange",
        nextAction: "Register",
      },
    },
    referenceIndex: invIndex,
  },
  "state-packet": {
    draft: {
      id: id("complete-state-packet"),
      kind: "state-packet",
      invariantPropositionRef: INV,
      data: {
        recognized: "Late discovery",
        modelAcceptedOrTested: "Dependency model",
        evidenceObserved: "Two examples",
        actionCompleted: "Diagnostic done",
        remainingBarrier: "uncertain",
        nextContainerJob: "Bound residual risk",
      },
    },
    referenceIndex: invIndex,
  },
  "decision-environment": {
    draft: {
      id: id("complete-decision-environment"),
      kind: "decision-environment",
      data: { answers: twelveAnswers },
    },
  },
  experiment: {
    draft: {
      id: id("complete-experiment"),
      kind: "experiment",
      data: {
        audience: "Dept leaders",
        targetBehavior: "Book review",
        blockingStateMechanism: "Implementation uncertainty",
        interventionMechanism: "Process transparency",
        intervention: "Two-week checkpoint map",
        proximalMeasure: "Booking abandonment down",
        commercialOutcome: "Closed sales up",
        tests: [
          "diagnostic",
          "mechanism",
          "execution",
          "routing",
          "outcome",
        ],
      },
    },
  },
  "state-flip-brief": {
    draft: {
      id: id("complete-state-flip-brief"),
      kind: "state-flip-brief",
      data: {
        fields: {
          currentState: "Unaware",
          currentStateEvidence: "Ignores pattern",
          targetState: "Recognizing",
          dominantBarrier: "unaware",
          stateFlipMechanism: "Cueing",
          intervention: "Moment + symptoms",
          container: "Webinar",
          transitionTest: "Classifies situation",
          failureInterpretation: "Maybe unconcerned",
          routingRule: "Next: significance",
        },
      },
    },
  },
  "campaign-brief": {
    draft: {
      id: id("complete-campaign-brief"),
      kind: "campaign-brief",
      invariantPropositionRef: INV,
      data: {
        placeholders: {
          personOrGroup: "Leaders",
          situation: "Late projects",
          statusQuoBehavior: "Push harder",
          dominantBarrierAndMechanism: "Misattribution",
          observableTargetBehavior: "Complete diagnostic",
          recognitionPlan: "Cue + cluster",
          significancePlan: "Trajectory",
          futureConcretePlan: "Simulation",
          uncertaintyResolution: "Matched proof",
          riskReduction: "Reversibility",
          frictionRemoval: "Scaffolding",
          promptPlan: "Calendar cue",
          reinforcementPlan: "First value",
          proximalBehaviorSignal: "Books review",
          commercialOrAdoptionOutcome: "Adopts map",
        },
        causalModelUpdating: {
          policy: "required",
          prediction: "Effort fixes it",
          diagnosticObservation: "Dependencies late",
          discrepancy: "Effort ≠ visibility",
          betterCausalModel: "Hidden deps",
          applicationMethod: "Self-diagnostic",
        },
      },
    },
    referenceIndex: invIndex,
  },
  "container-brief": {
    draft: {
      id: id("complete-container-brief"),
      kind: "container-brief",
      invariantPropositionRef: INV,
      data: {
        fields: {
          container: "Interactive webinar",
          classification: "virtual-live",
          entryState: "Unaware",
          exitState: "Recognizing",
          primaryStateFlipMechanism: "Self-classification",
          audienceBehaviorInside: "Classify pattern",
          causalProposition: "Invariant text",
          primaryStateTransition: "unaware-to-recognizing",
          evidenceOrProof: "Worked example",
          frictionRemoval: "One click join",
          prompt: "Complete poll",
          reinforcement: "Send diagnosis",
          transitionTest: "Correct classification",
          handoff: "State packet to next session",
        },
      },
    },
    referenceIndex: invIndex,
  },
  "individual-asset-brief": {
    draft: {
      id: id("complete-individual-asset-brief"),
      kind: "individual-asset-brief",
      invariantPropositionRef: INV,
      data: {
        audienceBlocker: "Dept leader / unaware",
        currentState: "Unaware",
        targetState: "Recognizing",
        mechanism: "Situational cue",
        execution: "Email with moment",
        proof: "Two symptoms",
        action: "Reply with classification",
        handoff: "Invite to webinar",
        measurement: "Reply rate with label",
      },
    },
    referenceIndex: invIndex,
  },
};

describe("all 16 artifact schemas — happy-path completion", () => {
  it("covers every ARTIFACT_KINDS entry", () => {
    expect(Object.keys(completeDrafts).sort()).toEqual(
      [...ARTIFACT_KINDS].sort(),
    );
  });

  for (const kind of ARTIFACT_KINDS) {
    it(`completes ${kind}`, () => {
      const fixture = completeDrafts[kind];
      const r = design({
        draft: fixture.draft,
        ...(fixture.referenceIndex
          ? { referenceIndex: fixture.referenceIndex }
          : {}),
      });
      expect(r.ok, `${kind} should validate`).toBe(true);
      if (!r.ok) return;
      expect(r.data.status, `${kind} status`).toBe("pass");
      expect(r.data.readiness, `${kind} readiness`).toBe(true);
      expect(r.data.completeArtifact, `${kind} completeArtifact`).not.toBeNull();
      expect(r.data.completeArtifact?.kind).toBe(kind);
      expect(r.data.missingPaths).toEqual([]);
    });
  }
});

describe("nested fields/placeholders boundary", () => {
  it("rejects unknown nested keys under state-flip-brief.fields", () => {
    const r = design({
      draft: {
        id: id("sfb-bad-nested"),
        kind: "state-flip-brief",
        data: {
          fields: {
            currentState: "a",
            currentStateEvidence: "b",
            targetState: "c",
            dominantBarrier: "d",
            stateFlipMechanism: "e",
            intervention: "f",
            container: "g",
            transitionTest: "h",
            failureInterpretation: "i",
            routingRule: "j",
            unexpectedNested: "nope",
          },
        },
      },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("INVALID_INPUT");
    expect(
      r.error.issues?.some((i) => i.path.includes("unexpectedNested")),
    ).toBe(true);
  });

  it("rejects unknown nested keys under campaign-brief.placeholders", () => {
    const r = design({
      draft: {
        id: id("camp-bad-nested"),
        kind: "campaign-brief",
        invariantPropositionRef: INV,
        data: {
          placeholders: {
            personOrGroup: "a",
            situation: "b",
            statusQuoBehavior: "c",
            dominantBarrierAndMechanism: "d",
            observableTargetBehavior: "e",
            recognitionPlan: "f",
            significancePlan: "g",
            futureConcretePlan: "h",
            uncertaintyResolution: "i",
            riskReduction: "j",
            frictionRemoval: "k",
            promptPlan: "l",
            reinforcementPlan: "m",
            proximalBehaviorSignal: "n",
            commercialOrAdoptionOutcome: "o",
            rogueKey: "x",
          },
          causalModelUpdating: { policy: "not-applicable" },
        },
      },
      referenceIndex: invIndex,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("INVALID_INPUT");
  });

  it("rejects unknown top-level keys on container-brief (compiler schema)", () => {
    const base = completeDrafts["container-brief"].draft as {
      data: Record<string, unknown>;
    };
    const r = design({
      draft: {
        id: id("cb-bad-top"),
        kind: "container-brief",
        invariantPropositionRef: INV,
        data: { ...base.data, notInSchema: true },
      },
      referenceIndex: invIndex,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("INVALID_INPUT");
  });
});
