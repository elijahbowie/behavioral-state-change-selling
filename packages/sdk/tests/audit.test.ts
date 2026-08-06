import { describe, it, expect } from "vitest";
import { audit } from "../src/operations/audit.js";
import { asKebabId } from "../src/types/common.js";

const id = (s: string) => asKebabId(s)!;

const inv = {
  id: id("inv-1"),
  kind: "invariant-proposition" as const,
  data: {
    personOrGroup: "p",
    situation: "s",
    observableProblem: "o",
    causalMechanism: "c",
    incompleteExplanation: "i",
    maintainingMechanism: "m",
    controllableMechanism: "ctrl",
    method: "method",
    outcome: "out",
    conditions: "cond",
    completeExchange: "ex",
    nextAction: "next",
  },
};

describe("audit", () => {
  it("resolves refs across bundle", () => {
    const r = audit({
      drafts: [
        inv,
        {
          id: id("ct-1"),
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
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.readiness).toBe(true);
    expect(r.data.status).toBe("pass");
  });

  it("duplicate IDs fail", () => {
    const r = audit({ drafts: [inv, { ...inv }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.status).toBe("fail");
    expect(r.data.findings.some((f) => f.code === "DUPLICATE_ID")).toBe(true);
  });

  it("missing invariant continuity is unknown/not ready", () => {
    const r = audit({
      drafts: [
        {
          id: id("sp-1"),
          kind: "state-packet",
          data: { recognized: "x" },
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(
      r.data.findings.some((f) => f.code === "INVARIANT_CONTINUITY_MISSING"),
    ).toBe(true);
    expect(r.data.readiness).toBe(false);
    expect(r.data.status).toBe("unknown");
  });

  it("conflicting invariant IDs fail", () => {
    const r = audit({
      drafts: [
        { ...inv, id: id("inv-a") },
        { ...inv, id: id("inv-b") },
        {
          id: id("sp-1"),
          kind: "state-packet",
          invariantPropositionRef: id("inv-a"),
          data: {},
        },
        {
          id: id("sp-2"),
          kind: "state-packet",
          invariantPropositionRef: id("inv-b"),
          data: {},
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(
      r.data.findings.some((f) => f.code === "INVARIANT_CONTINUITY_CONFLICT"),
    ).toBe(true);
    expect(r.data.status).toBe("fail");
  });

  it("references to duplicate targets fail with DUPLICATE_REFERENCE_TARGET", () => {
    const r = audit({
      drafts: [
        { ...inv, id: id("inv-dup") },
        { ...inv, id: id("inv-dup") },
        {
          id: id("sp-1"),
          kind: "state-packet",
          invariantPropositionRef: id("inv-dup"),
          data: {
            recognized: "a",
            modelAcceptedOrTested: "b",
            evidenceObserved: "c",
            actionCompleted: "d",
            remainingBarrier: "e",
            nextContainerJob: "f",
          },
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(
      r.data.findings.some((f) => f.code === "DUPLICATE_REFERENCE_TARGET"),
    ).toBe(true);
    expect(r.data.status).toBe("fail");
  });
});
