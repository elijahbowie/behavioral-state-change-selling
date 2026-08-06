import { describe, it, expect } from "vitest";
import { diagnose } from "../src/operations/diagnose.js";
import type { QuestionId } from "../src/types/common.js";
import { MANIFEST_SOURCE_SHA256 } from "../src/generated/manifest-meta.js";

describe("diagnose", () => {
  it("maps Q1–Q8 no to barriers and Q9 yes to unreinforced", () => {
    const r = diagnose({
      answers: [
        { questionId: "Q1", answer: "no" },
        { questionId: "Q2", answer: "no" },
        { questionId: "Q3", answer: "no" },
        { questionId: "Q4", answer: "no" },
        { questionId: "Q5", answer: "no" },
        { questionId: "Q6", answer: "no" },
        { questionId: "Q7", answer: "no" },
        { questionId: "Q8", answer: "no" },
        { questionId: "Q9", answer: "yes" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.candidates).toEqual([
      "unaware",
      "unconcerned",
      "misattributing",
      "unconvinced",
      "uncertain",
      "constrained",
      "uncoordinated",
      "unprompted",
      "unreinforced",
    ]);
    expect(r.data.dominantState).toBeNull();
    expect(r.data.completeness).toBe(1);
    expect(r.meta.sourceHash).toBe(MANIFEST_SOURCE_SHA256);
  });

  it("preserves coexisting candidates and never sets dominant", () => {
    const r = diagnose({
      answers: [
        { questionId: "Q1", answer: "no" },
        { questionId: "Q5", answer: "no" },
        { questionId: "Q9", answer: "yes" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.candidates).toEqual([
      "unaware",
      "uncertain",
      "unreinforced",
    ]);
    expect(r.data.dominantState).toBeNull();
  });

  it("tracks unknown and omitted; yes on Q1–Q8 does not add barrier", () => {
    const r = diagnose({
      answers: [
        { questionId: "Q1", answer: "yes" },
        { questionId: "Q2", answer: "unknown" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.candidates).toEqual([]);
    expect(r.data.answered).toEqual(["Q1"]);
    expect(r.data.unknown).toEqual(["Q2"]);
    expect(r.data.omitted).toEqual([
      "Q3",
      "Q4",
      "Q5",
      "Q6",
      "Q7",
      "Q8",
      "Q9",
    ]);
  });

  it("rejects duplicates and empty", () => {
    expect(
      diagnose({
        answers: [
          { questionId: "Q1", answer: "no" },
          { questionId: "Q1", answer: "yes" },
        ],
      }).ok,
    ).toBe(false);
    expect(diagnose({ answers: [] }).ok).toBe(false);
    const tooMany = Array.from({ length: 10 }, (_, i) => ({
      questionId: `Q${(i % 9) + 1}` as QuestionId,
      answer: "yes" as const,
    }));
    expect(diagnose({ answers: tooMany }).ok).toBe(false);
  });
});
