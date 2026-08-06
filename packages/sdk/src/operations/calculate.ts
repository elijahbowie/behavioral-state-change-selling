import type { CalculationKind, Result } from "../types/common.js";
import {
  formatCanonicalDecimal,
  parseDecimal,
} from "../utils/decimal.js";
import { createMeta, errResult, invalidInput, okResult } from "../utils/result.js";

export type StatusQuoBurdenInput = {
  kind: "status-quo-burden";
  frequency: string;
  impactPerOccurrence: string;
  timeHorizon: string;
  opportunityCost: string;
  unit: string;
};

export type NetDecisionValueInput = {
  kind: "net-decision-value";
  expectedBenefits: string;
  money: string;
  effort: string;
  disruption: string;
  residualRisk: string;
  opportunityCost: string;
  unit: string;
};

export type CalculateInput = StatusQuoBurdenInput | NetDecisionValueInput;

export type CalculateOutput = {
  kind: CalculationKind;
  value: string;
  unit: string;
  formula:
    | "frequency × impactPerOccurrence × timeHorizon + opportunityCost"
    | "expectedBenefits − money − effort − disruption − residualRisk − opportunityCost";
};

function requireUnit(unit: unknown, meta: ReturnType<typeof createMeta>) {
  if (typeof unit !== "string" || unit.length === 0) {
    return invalidInput("unit must be a non-empty string", meta);
  }
  return null;
}

export function calculate(input: CalculateInput): Result<CalculateOutput> {
  const meta = createMeta("calculate");
  if (input === null || typeof input !== "object" || typeof input.kind !== "string") {
    return invalidInput("calculate input must include a kind discriminant", meta);
  }

  if (input.kind !== "status-quo-burden" && input.kind !== "net-decision-value") {
    return errResult(
      {
        code: "UNSUPPORTED_CALCULATION",
        message: `Unsupported calculation kind: ${String((input as { kind: string }).kind)}`,
      },
      meta,
    );
  }

  const unitErr = requireUnit(input.unit, meta);
  if (unitErr) return unitErr;

  if (input.kind === "status-quo-burden") {
    const fields = [
      "frequency",
      "impactPerOccurrence",
      "timeHorizon",
      "opportunityCost",
    ] as const;
    const parsed: Record<(typeof fields)[number], ReturnType<typeof parseDecimal>> =
      {
        frequency: null,
        impactPerOccurrence: null,
        timeHorizon: null,
        opportunityCost: null,
      };
    for (const f of fields) {
      const raw = input[f];
      if (typeof raw !== "string") {
        return invalidInput(`${f} must be a canonical decimal string`, meta);
      }
      const d = parseDecimal(raw);
      if (d === null) {
        return invalidInput(
          `${f} must be a nonnegative canonical decimal (no exponent, ≤24 significant digits)`,
          meta,
          [{ path: f, message: "Invalid decimal", code: "INVALID_DECIMAL" }],
        );
      }
      parsed[f] = d;
    }
    const value = parsed
      .frequency!.times(parsed.impactPerOccurrence!)
      .times(parsed.timeHorizon!)
      .plus(parsed.opportunityCost!);
    return okResult(
      {
        kind: "status-quo-burden",
        value: formatCanonicalDecimal(value),
        unit: input.unit,
        formula:
          "frequency × impactPerOccurrence × timeHorizon + opportunityCost",
      },
      meta,
    );
  }

  // net-decision-value
  const fields = [
    "expectedBenefits",
    "money",
    "effort",
    "disruption",
    "residualRisk",
    "opportunityCost",
  ] as const;
  const parsed: Record<(typeof fields)[number], ReturnType<typeof parseDecimal>> =
    {
      expectedBenefits: null,
      money: null,
      effort: null,
      disruption: null,
      residualRisk: null,
      opportunityCost: null,
    };
  for (const f of fields) {
    const raw = input[f];
    if (typeof raw !== "string") {
      return invalidInput(`${f} must be a canonical decimal string`, meta);
    }
    const d = parseDecimal(raw);
    if (d === null) {
      return invalidInput(
        `${f} must be a nonnegative canonical decimal (no exponent, ≤24 significant digits)`,
        meta,
        [{ path: f, message: "Invalid decimal", code: "INVALID_DECIMAL" }],
      );
    }
    parsed[f] = d;
  }
  const value = parsed
    .expectedBenefits!.minus(parsed.money!)
    .minus(parsed.effort!)
    .minus(parsed.disruption!)
    .minus(parsed.residualRisk!)
    .minus(parsed.opportunityCost!);

  return okResult(
    {
      kind: "net-decision-value",
      value: formatCanonicalDecimal(value),
      unit: input.unit,
      formula:
        "expectedBenefits − money − effort − disruption − residualRisk − opportunityCost",
    },
    meta,
  );
}
