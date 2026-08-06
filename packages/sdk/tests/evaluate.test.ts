import { describe, it, expect } from "vitest";
import { evaluate } from "../src/operations/evaluate.js";
import type {
  NegativeGuardrail,
  PositiveGuardrail,
} from "../src/operations/evaluate.js";
import {
  TRANSITION_EVIDENCE,
  TRANSITION_IDS,
} from "../src/constants/canonical.js";
import type { TransitionId } from "../src/types/common.js";

const negatives = (
  judgment: NegativeGuardrail["judgment"] = "not_worsened",
): NegativeGuardrail[] =>
  (
    [
      "cancellations",
      "fit-quality",
      "regret",
      "adoption",
      "support-burden",
      "refunds",
      "trust",
      "long-term-value",
    ] as const
  ).map((id) => ({ id, judgment }));

const positives = (
  judgment: PositiveGuardrail["judgment"] = "improved",
): PositiveGuardrail[] => [
  { id: "appropriate-action-likelihood", judgment },
  { id: "action-quality-stability", judgment },
];

function assessmentsAll(
  transitionId: TransitionId,
  status: "met" | "unmet" | "unknown",
) {
  return TRANSITION_EVIDENCE[transitionId].map((c) => ({
    criterionId: c.id,
    status,
  }));
}

describe("evaluate — all nine transition IDs", () => {
  it.each([...TRANSITION_IDS])(
    "%s: changed + all met → route changed, successful true",
    (transitionId) => {
      const r = evaluate({
        transitionId,
        judgment: "changed",
        evidence: [{ kind: "behavior", summary: "observed" }],
        assessments: assessmentsAll(transitionId, "met"),
        negativeGuardrails: negatives(),
        positiveGuardrails: positives(),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.data.outcome).toBe("changed");
      expect(r.data.route).toEqual({
        branch: "changed",
        instruction: "advance",
      });
      expect(r.data.successful).toBe(true);
      expect(r.data.trace.judgmentConflict).toBe(false);
    },
  );

  it.each([...TRANSITION_IDS])(
    "%s: not_changed + all unmet → route not_changed, successful false",
    (transitionId) => {
      const r = evaluate({
        transitionId,
        judgment: "not_changed",
        evidence: [{ kind: "statement", summary: "said no change" }],
        assessments: assessmentsAll(transitionId, "unmet"),
        negativeGuardrails: negatives(),
        positiveGuardrails: positives("not_improved"),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.data.outcome).toBe("not_changed");
      expect(r.data.route).toEqual({
        branch: "not_changed",
        instruction: "retry-mechanism",
      });
      expect(r.data.successful).toBe(false);
    },
  );

  it.each([...TRANSITION_IDS])(
    "%s: changed + all unmet → conflict, successful null",
    (transitionId) => {
      const r = evaluate({
        transitionId,
        judgment: "changed",
        evidence: [{ kind: "behavior", summary: "claimed" }],
        assessments: assessmentsAll(transitionId, "unmet"),
        negativeGuardrails: negatives(),
        positiveGuardrails: positives(),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.data.trace.judgmentConflict).toBe(true);
      expect(r.data.outcome).toBe("inconclusive");
      expect(r.data.successful).toBeNull();
      expect(r.data.route?.branch).toBe("inconclusive");
    },
  );

  it.each([...TRANSITION_IDS])(
    "%s: not_changed + all met → conflict, successful null",
    (transitionId) => {
      const r = evaluate({
        transitionId,
        judgment: "not_changed",
        evidence: [{ kind: "prediction", summary: "p" }],
        assessments: assessmentsAll(transitionId, "met"),
        negativeGuardrails: negatives(),
        positiveGuardrails: positives(),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.data.trace.judgmentConflict).toBe(true);
      expect(r.data.outcome).toBe("inconclusive");
      expect(r.data.successful).toBeNull();
    },
  );
});

describe("evaluate — nonaggregation, guardrails, route/null branches", () => {
  it("missing judgment → inconclusive, successful null", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      evidence: [{ kind: "behavior", summary: "x" }],
      assessments: assessmentsAll("unaware-to-recognizing", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.trace.missingJudgment).toBe(true);
    expect(r.data.outcome).toBe("inconclusive");
    expect(r.data.successful).toBeNull();
    expect(r.data.route?.branch).toBe("inconclusive");
    expect(r.data.route?.instruction).toBe("collect-stronger-evidence");
  });

  it("engagement-only → inconclusive, successful null", () => {
    const r = evaluate({
      transitionId: "unconcerned-to-prioritized",
      judgment: "changed",
      evidence: [{ kind: "engagement", summary: "click" }],
      assessments: assessmentsAll("unconcerned-to-prioritized", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.trace.engagementOnly).toBe(true);
    expect(r.data.outcome).toBe("inconclusive");
    expect(r.data.successful).toBeNull();
  });

  it("caller inconclusive → successful null", () => {
    const r = evaluate({
      transitionId: "uncoordinated-to-aligned",
      judgment: "inconclusive",
      evidence: [{ kind: "statement", summary: "unsure" }],
      assessments: assessmentsAll("uncoordinated-to-aligned", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.outcome).toBe("inconclusive");
    expect(r.data.successful).toBeNull();
    expect(r.data.route?.branch).toBe("inconclusive");
  });

  it("route is never null on ok results; successful null covers null branch", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      judgment: "inconclusive",
      evidence: [{ kind: "statement", summary: "unsure" }],
      assessments: assessmentsAll("unaware-to-recognizing", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.route).not.toBeNull();
    expect(r.data.route?.branch).toBe("inconclusive");
    expect(r.data.successful).toBeNull();
  });

  it("mixed met/unmet never aggregates into conflict", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      judgment: "changed",
      evidence: [{ kind: "choice", summary: "selected" }],
      assessments: [
        { criterionId: "select-situation", status: "met" },
        { criterionId: "name-pattern", status: "unmet" },
        { criterionId: "identify-examples", status: "met" },
        { criterionId: "begin-diagnostic", status: "met" },
        { criterionId: "distinguish-alternatives", status: "met" },
      ],
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.findings.some((f) => f.code === "MIXED_ASSESSMENTS")).toBe(
      true,
    );
    expect(r.data.trace.judgmentConflict).toBe(false);
    expect(r.data.outcome).toBe("changed");
    expect(r.data.successful).toBe(true);
  });

  it("unknown assessments never aggregate", () => {
    const r = evaluate({
      transitionId: "constrained-to-enabled",
      judgment: "changed",
      evidence: [{ kind: "continued_behavior", summary: "repeated" }],
      assessments: assessmentsAll("constrained-to-enabled", "unknown"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.findings.some((f) => f.code === "MIXED_ASSESSMENTS")).toBe(
      true,
    );
    expect(r.data.trace.judgmentConflict).toBe(false);
    expect(r.data.outcome).toBe("changed");
  });

  it("worsened negative guardrail → successful false", () => {
    const r = evaluate({
      transitionId: "unprompted-to-acting",
      judgment: "changed",
      evidence: [{ kind: "behavior", summary: "acted" }],
      assessments: assessmentsAll("unprompted-to-acting", "met"),
      negativeGuardrails: negatives("worsened"),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.quality.anyWorsened).toBe(true);
    expect(r.data.successful).toBe(false);
    expect(r.data.route?.branch).toBe("changed");
  });

  it("positives not_improved → successful false on changed", () => {
    const r = evaluate({
      transitionId: "unreinforced-to-adopted",
      judgment: "changed",
      evidence: [{ kind: "continued_behavior", summary: "repeat use" }],
      assessments: assessmentsAll("unreinforced-to-adopted", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives("not_improved"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.quality.positivesImproved).toBe(false);
    expect(r.data.successful).toBe(false);
  });

  it("positives unknown → positivesImproved null; successful still true", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      judgment: "changed",
      evidence: [{ kind: "behavior", summary: "ok" }],
      assessments: assessmentsAll("unaware-to-recognizing", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: positives("unknown"),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.quality.positivesImproved).toBeNull();
    expect(r.data.successful).toBe(true);
  });

  it("all eight negative ids; unknown judgments do not worsen", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      judgment: "changed",
      evidence: [{ kind: "behavior", summary: "x" }],
      assessments: assessmentsAll("unaware-to-recognizing", "met"),
      negativeGuardrails: negatives("unknown"),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.quality.negativeGuardrails).toHaveLength(8);
    expect(r.data.quality.anyWorsened).toBe(false);
  });

  it("requires both positive criteria", () => {
    const r = evaluate({
      transitionId: "unaware-to-recognizing",
      judgment: "changed",
      evidence: [{ kind: "behavior", summary: "x" }],
      assessments: assessmentsAll("unaware-to-recognizing", "met"),
      negativeGuardrails: negatives(),
      positiveGuardrails: [
        { id: "appropriate-action-likelihood", judgment: "improved" },
      ] as PositiveGuardrail[],
    });
    expect(r.ok).toBe(false);
  });

  it("rejects unknown transition id", () => {
    const r = evaluate({
      transitionId: "not-a-transition" as TransitionId,
      judgment: "changed",
      evidence: [{ kind: "behavior", summary: "x" }],
      assessments: [],
      negativeGuardrails: negatives(),
      positiveGuardrails: positives(),
    });
    expect(r.ok).toBe(false);
  });
});
