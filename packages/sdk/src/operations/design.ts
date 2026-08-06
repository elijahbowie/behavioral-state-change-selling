import { validateDraft } from "../artifacts/validate.js";
import type {
  ArtifactDraft,
  CompleteArtifact,
  ReferenceIndexItem,
} from "../types/artifact.js";
import type { Finding, FindingStatus, Result } from "../types/common.js";
import {
  aggregateStatus,
  createMeta,
  invalidInput,
  okResult,
  sortFindings,
} from "../utils/result.js";
import { asKebabId } from "../types/common.js";
import { ARTIFACT_KINDS } from "../types/artifact-data.js";

export type DesignInput = {
  draft: unknown;
  referenceIndex?: ReferenceIndexItem[];
};

export type DesignOutput = {
  normalizedDraft: ArtifactDraft;
  missingPaths: string[];
  findings: Finding[];
  completeArtifact: CompleteArtifact | null;
  status: FindingStatus;
  readiness: boolean;
};

const KIND_SET = new Set<string>(ARTIFACT_KINDS);

export function design(input: DesignInput): Result<DesignOutput> {
  const meta = createMeta("design");
  if (input === null || typeof input !== "object") {
    return invalidInput("design input must be an object", meta);
  }

  if (input.referenceIndex !== undefined) {
    if (!Array.isArray(input.referenceIndex)) {
      return invalidInput("referenceIndex must be an array", meta);
    }
    if (
      input.referenceIndex.length < 1 ||
      input.referenceIndex.length > 50
    ) {
      return invalidInput("referenceIndex must contain 1–50 items when provided", meta);
    }
    for (let i = 0; i < input.referenceIndex.length; i++) {
      const item = input.referenceIndex[i];
      if (
        item === null ||
        typeof item !== "object" ||
        typeof item.id !== "string" ||
        asKebabId(item.id) === null ||
        typeof item.kind !== "string" ||
        !KIND_SET.has(item.kind)
      ) {
        return invalidInput(`referenceIndex[${i}] is malformed`, meta);
      }
    }
  }

  const validated = validateDraft(input.draft, input.referenceIndex);
  if (!validated.ok) {
    return invalidInput("Draft is malformed or contains unknown keys", meta, validated.issues);
  }

  const { validation } = validated;
  const findings = sortFindings(validation.findings);
  const status = aggregateStatus(findings);

  return okResult(
    {
      normalizedDraft: validation.normalized,
      missingPaths: validation.missingPaths,
      findings,
      completeArtifact: validation.completeArtifact,
      status,
      readiness: validation.readiness,
    },
    meta,
  );
}
