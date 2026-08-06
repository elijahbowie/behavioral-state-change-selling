import { describe, it, expect } from "vitest";
import { design } from "../src/operations/design.js";
import { asKebabId } from "../src/types/common.js";
import {
  ACTION_LADDER_STEPS,
  OPERATIONAL_SPINE_ROWS,
} from "../src/constants/canonical.js";
import { MANIFEST } from "../src/manifest/loadManifest.js";
import {
  aggregateStatus,
  sortFindings,
} from "../src/utils/result.js";
import type { Finding } from "../src/types/common.js";

const id = (s: string) => asKebabId(s)!;

function completeBehavior() {
  return {
    id: id("beh-1"),
    kind: "behavior-specification" as const,
    data: {
      personOrGroup: "Dept leader",
      situation: "Missed deadlines",
      statusQuoBehavior: "Ask for more effort",
      observableNextAction: "Complete diagnostic",
      contextTimeframe: "This week",
      immediatePayoff: "Visual diagnosis",
    },
  };
}

describe("design", () => {
  it("completes a valid behavior-specification", () => {
    const r = design({ draft: completeBehavior() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.status).toBe("pass");
    expect(r.data.readiness).toBe(true);
    expect(r.data.completeArtifact).not.toBeNull();
  });

  it("treats missing known fields as findings", () => {
    const r = design({
      draft: {
        id: id("beh-2"),
        kind: "behavior-specification",
        data: { personOrGroup: "X" },
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.missingPaths.length).toBeGreaterThan(0);
    expect(r.data.readiness).toBe(false);
    expect(r.data.findings.some((f) => f.code === "MISSING_FIELD")).toBe(true);
  });

  it("rejects unknown keys as INVALID_INPUT", () => {
    const r = design({
      draft: {
        ...completeBehavior(),
        data: { ...completeBehavior().data, extraField: "nope" },
      },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("INVALID_INPUT");
  });

  it("enforces singular observable next action (string not array)", () => {
    const r = design({
      draft: {
        ...completeBehavior(),
        data: {
          ...completeBehavior().data,
          observableNextAction: ["a", "b"] as unknown as string,
        },
      },
    });
    expect(r.ok).toBe(false);
  });

  it("uses compiler spine/ladder literals from generated manifest", () => {
    expect(OPERATIONAL_SPINE_ROWS).toEqual(MANIFEST.spine);
    expect(ACTION_LADDER_STEPS).toEqual(MANIFEST.ladder);
    expect(OPERATIONAL_SPINE_ROWS).toHaveLength(12);
    expect(ACTION_LADDER_STEPS).toHaveLength(10);
  });

  it("injects immutable operational-spine and rejects override", () => {
    const ok = design({
      draft: { id: id("spine-1"), kind: "operational-spine", data: {} },
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect((ok.data.normalizedDraft.data as { rows: unknown }).rows).toEqual(
      OPERATIONAL_SPINE_ROWS,
    );
    expect(ok.data.readiness).toBe(true);

    const bad = design({
      draft: {
        id: id("spine-2"),
        kind: "operational-spine",
        data: { rows: OPERATIONAL_SPINE_ROWS.slice(0, 11) },
      },
    });
    expect(bad.ok).toBe(false);
  });

  it("unresolved refs make readiness false", () => {
    const r = design({
      draft: {
        id: id("ct-1"),
        kind: "commercial-transition",
        invariantPropositionRef: id("inv-missing"),
        data: {
          diagnosedPattern: "a",
          mechanism: "b",
          implementationGap: "c",
          offerVehicle: "d",
          componentToBarrierMappings: [],
          fitNonFit: "fit / non-fit",
          exchange: "g",
          nextAction: "h",
        },
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.readiness).toBe(false);
    expect(
      r.data.findings.some((f) => f.code === "UNRESOLVED_REFERENCE"),
    ).toBe(true);
  });

  it("resolves refs via index", () => {
    const r = design({
      draft: {
        id: id("ct-2"),
        kind: "commercial-transition",
        invariantPropositionRef: id("inv-1"),
        data: {
          diagnosedPattern: "a",
          mechanism: "b",
          implementationGap: "c",
          offerVehicle: "d",
          componentToBarrierMappings: [],
          fitNonFit: "e",
          exchange: "g",
          nextAction: "h",
        },
      },
      referenceIndex: [{ id: id("inv-1"), kind: "invariant-proposition" }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.readiness).toBe(true);
    expect(r.data.status).toBe("pass");
  });

  it("state-packet six fields recommended not mandatory", () => {
    const r = design({
      draft: {
        id: id("sp-1"),
        kind: "state-packet",
        invariantPropositionRef: id("inv-1"),
        data: {},
      },
      referenceIndex: [{ id: id("inv-1"), kind: "invariant-proposition" }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.readiness).toBe(true);
  });

  it("criterion key collision is INVALID_INPUT", () => {
    const r = design({
      draft: {
        id: id("vc-1"),
        kind: "value-construction",
        data: {
          valuedOutcome: "o",
          statusQuoCostsAdvantages: "c",
          benefitDimensions: {
            directResult: "1",
            avoidedLoss: "2",
            time: "3",
            capability: "4",
            confidence: "5",
            strategicOptionValue: "6",
          },
          completeExchange: "x",
          comparableOptions: [
            { key: "Continue", label: "A" },
            { key: "continue", label: "B" },
          ],
          buyerCalculationMethod: "rank",
        },
      },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.issues?.some((i) => i.code === "CRITERION_COLLISION")).toBe(
      true,
    );
  });

  it("individual-asset singular action; container singular transition", () => {
    const a = design({
      draft: {
        id: id("ia-1"),
        kind: "individual-asset-brief",
        invariantPropositionRef: id("inv-1"),
        data: {
          audienceBlocker: "a",
          currentState: "b",
          targetState: "c",
          mechanism: "d",
          execution: "e",
          proof: "f",
          action: ["one", "two"] as unknown as string,
          handoff: "h",
          measurement: "m",
        },
      },
      referenceIndex: [{ id: id("inv-1"), kind: "invariant-proposition" }],
    });
    expect(a.ok).toBe(false);

    const c = design({
      draft: {
        id: id("cb-1"),
        kind: "container-brief",
        invariantPropositionRef: id("inv-1"),
        data: {
          fields: {
            container: "a",
            classification: "b",
            entryState: "c",
            exitState: "d",
            primaryStateFlipMechanism: "e",
            audienceBehaviorInside: "f",
            causalProposition: "g",
            primaryStateTransition: ["one", "two"] as unknown as string,
            evidenceOrProof: "i",
            frictionRemoval: "j",
            prompt: "k",
            reinforcement: "l",
            transitionTest: "m",
            handoff: "n",
          },
        },
      },
      referenceIndex: [{ id: id("inv-1"), kind: "invariant-proposition" }],
    });
    expect(c.ok).toBe(false);
    if (c.ok) return;
    expect(c.error.issues?.some((i) => i.code === "SINGULAR_RULE")).toBe(true);
  });

  it("value keys: NFKC + whitespace collapse + sort by code point", () => {
    const r = design({
      draft: {
        id: id("vc-2"),
        kind: "value-construction",
        data: {
          valuedOutcome: "o",
          statusQuoCostsAdvantages: "c",
          benefitDimensions: {
            directResult: "1",
            avoidedLoss: "2",
            time: "3",
            capability: "4",
            confidence: "5",
            strategicOptionValue: "6",
          },
          completeExchange: "x",
          comparableOptions: [
            { key: "Zebra", label: "Z" },
            { key: "  Alpha\u00A0Beta  ", label: "A" },
            { key: "ﬁnal", label: "F" },
          ],
          buyerCalculationMethod: "rank",
        },
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const opts = (
      r.data.normalizedDraft.data as {
        comparableOptions: { key: string }[];
      }
    ).comparableOptions;
    expect(opts.map((o) => o.key)).toEqual(["alpha beta", "final", "zebra"]);
  });

  it("status precedence fail > unknown > pass; findings sorted canonically", () => {
    const findings: Finding[] = [
      {
        code: "MISSING_FIELD",
        status: "pass",
        path: "z",
        message: "ok",
      },
      {
        code: "UNRESOLVED_REFERENCE",
        status: "unknown",
        path: "a",
        message: "maybe",
      },
      {
        code: "INVALID_FIELD",
        status: "fail",
        path: "m",
        message: "bad",
      },
    ];
    expect(aggregateStatus(findings)).toBe("fail");
    expect(
      aggregateStatus(findings.filter((f) => f.status !== "fail")),
    ).toBe("unknown");
    expect(
      aggregateStatus(findings.filter((f) => f.status === "pass")),
    ).toBe("pass");
    const sorted = sortFindings(findings);
    expect(sorted.map((f) => f.status)).toEqual(["fail", "unknown", "pass"]);
  });
});
