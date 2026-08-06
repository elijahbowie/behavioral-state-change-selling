import { describe, it, expect } from "vitest";
import { calculate } from "../src/operations/calculate.js";

describe("calculate", () => {
  it("computes status-quo-burden", () => {
    const r = calculate({
      kind: "status-quo-burden",
      frequency: "12",
      impactPerOccurrence: "3.5",
      timeHorizon: "2",
      opportunityCost: "10",
      unit: "hours",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 12 * 3.5 * 2 + 10 = 94
    expect(r.data.value).toBe("94");
    expect(r.data.unit).toBe("hours");
  });

  it("computes net-decision-value including negative", () => {
    const r = calculate({
      kind: "net-decision-value",
      expectedBenefits: "100",
      money: "40",
      effort: "30",
      disruption: "20",
      residualRisk: "15",
      opportunityCost: "10",
      unit: "USD",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 100 - 40 - 30 - 20 - 15 - 10 = -15
    expect(r.data.value).toBe("-15");
  });

  it("rejects exponent and oversize significant digits", () => {
    expect(
      calculate({
        kind: "status-quo-burden",
        frequency: "1e3",
        impactPerOccurrence: "1",
        timeHorizon: "1",
        opportunityCost: "0",
        unit: "x",
      }).ok,
    ).toBe(false);
    expect(
      calculate({
        kind: "status-quo-burden",
        frequency: "1234567890123456789012345",
        impactPerOccurrence: "1",
        timeHorizon: "1",
        opportunityCost: "0",
        unit: "x",
      }).ok,
    ).toBe(false);
  });

  it("returns UNSUPPORTED_CALCULATION for other kinds", () => {
    const r = calculate({
      kind: "proportional-heuristic" as "status-quo-burden",
      frequency: "1",
      impactPerOccurrence: "1",
      timeHorizon: "1",
      opportunityCost: "0",
      unit: "x",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("UNSUPPORTED_CALCULATION");
  });
});
