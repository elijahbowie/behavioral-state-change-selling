import {
  DIAGNOSTIC_BARRIER_ON_NO,
  QUESTION_IDS,
} from "../constants/canonical.js";
import type {
  BarrierStateId,
  DiagnosticAnswer,
  QuestionId,
  Result,
} from "../types/common.js";
import { createMeta, invalidInput, okResult } from "../utils/result.js";

export type DiagnoseAnswer = {
  questionId: QuestionId;
  answer: DiagnosticAnswer;
};

export type DiagnoseInput = {
  answers: DiagnoseAnswer[];
};

export type DiagnoseOutput = {
  candidates: BarrierStateId[];
  answered: QuestionId[];
  unknown: QuestionId[];
  omitted: QuestionId[];
  completeness: number;
  /** Always null — SDK never infers a dominant state. */
  dominantState: BarrierStateId | null;
};

const VALID_ANSWERS = new Set<DiagnosticAnswer>(["yes", "no", "unknown"]);
const VALID_Q = new Set<string>(QUESTION_IDS);

export function diagnose(input: DiagnoseInput): Result<DiagnoseOutput> {
  const meta = createMeta("diagnose");
  if (
    input === null ||
    typeof input !== "object" ||
    !Array.isArray(input.answers)
  ) {
    return invalidInput("answers must be an array of 1–9 unique Q1–Q9 entries", meta);
  }
  const { answers } = input;
  if (answers.length < 1 || answers.length > 9) {
    return invalidInput("answers must contain 1–9 entries", meta);
  }

  const seen = new Set<QuestionId>();
  const answered: QuestionId[] = [];
  const unknown: QuestionId[] = [];
  const candidateSet = new Set<BarrierStateId>();

  for (let i = 0; i < answers.length; i++) {
    const a = answers[i];
    if (
      a === null ||
      typeof a !== "object" ||
      typeof a.questionId !== "string" ||
      typeof a.answer !== "string"
    ) {
      return invalidInput(`answers[${i}] is malformed`, meta);
    }
    if (!VALID_Q.has(a.questionId)) {
      return invalidInput(`answers[${i}].questionId is not Q1–Q9`, meta);
    }
    if (!VALID_ANSWERS.has(a.answer as DiagnosticAnswer)) {
      return invalidInput(
        `answers[${i}].answer must be yes|no|unknown`,
        meta,
      );
    }
    const qid = a.questionId as QuestionId;
    if (seen.has(qid)) {
      return invalidInput(`Duplicate questionId ${qid}`, meta);
    }
    seen.add(qid);

    if (a.answer === "unknown") {
      unknown.push(qid);
    } else {
      answered.push(qid);
    }

    if (qid === "Q9") {
      if (a.answer === "yes") candidateSet.add("unreinforced");
    } else if (a.answer === "no") {
      candidateSet.add(DIAGNOSTIC_BARRIER_ON_NO[qid]);
    }
  }

  // Canonical order for candidates by barrier table order
  const barrierOrder: BarrierStateId[] = [
    "unaware",
    "unconcerned",
    "misattributing",
    "unconvinced",
    "uncertain",
    "constrained",
    "uncoordinated",
    "unprompted",
    "unreinforced",
  ];
  const candidates = barrierOrder.filter((b) => candidateSet.has(b));

  const omitted = QUESTION_IDS.filter((q) => !seen.has(q));
  const completeness = seen.size / QUESTION_IDS.length;

  // Stable sort answered/unknown/omitted by Q order
  const qRank = (q: QuestionId) => QUESTION_IDS.indexOf(q);
  answered.sort((a, b) => qRank(a) - qRank(b));
  unknown.sort((a, b) => qRank(a) - qRank(b));

  return okResult(
    {
      candidates,
      answered,
      unknown,
      omitted: [...omitted],
      completeness,
      dominantState: null,
    },
    meta,
  );
}
