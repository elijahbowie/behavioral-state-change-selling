import { validateDraft } from "../artifacts/validate.js";
import { KINDS_REQUIRING_INVARIANT_FOR_AUDIT_READY } from "../types/artifact-data.js";
import type { ArtifactDraft, ReferenceIndexItem } from "../types/artifact.js";
import type {
  ArtifactId,
  ArtifactKind,
  Finding,
  FindingStatus,
  Result,
} from "../types/common.js";
import {
  aggregateStatus,
  createMeta,
  invalidInput,
  okResult,
  sortFindings,
} from "../utils/result.js";

export type AuditInput = {
  drafts: unknown[];
};

export type ArtifactAuditCheck = {
  id: ArtifactId;
  kind: ArtifactKind;
  findings: Finding[];
  status: FindingStatus;
  readiness: boolean;
};

export type AuditOutput = {
  artifacts: ArtifactAuditCheck[];
  findings: Finding[];
  status: FindingStatus;
  readiness: boolean;
};

export function audit(input: AuditInput): Result<AuditOutput> {
  const meta = createMeta("audit");
  if (
    input === null ||
    typeof input !== "object" ||
    !Array.isArray(input.drafts)
  ) {
    return invalidInput("drafts must be an array of 1–50 drafts", meta);
  }
  if (input.drafts.length < 1 || input.drafts.length > 50) {
    return invalidInput("drafts must contain 1–50 entries", meta);
  }

  // First pass: validate shapes and collect IDs
  const parsed: {
    draft: ArtifactDraft;
    findings: Finding[];
    readiness: boolean;
    status: FindingStatus;
  }[] = [];
  const idCounts = new Map<string, number>();
  const aggregate: Finding[] = [];

  for (let i = 0; i < input.drafts.length; i++) {
    const raw = input.drafts[i];
    // Temporary validate without index — rebuild after index known
    const v = validateDraft(raw);
    if (!v.ok) {
      return invalidInput(`drafts[${i}] is malformed`, meta, v.issues);
    }
    const id = v.validation.normalized.id;
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }

  const duplicateIds = [...idCounts.entries()]
    .filter(([, n]) => n > 1)
    .map(([id]) => id)
    .sort();

  for (const id of duplicateIds) {
    aggregate.push({
      code: "DUPLICATE_ID",
      status: "fail",
      path: "id",
      message: `Duplicate artifact id ${id}`,
      artifactId: id as ArtifactId,
    });
  }

  // Build reference index from unique IDs only; refs to dups fail
  const uniqueIndex: ReferenceIndexItem[] = [];
  const seenUnique = new Set<string>();
  for (const raw of input.drafts) {
    const v = validateDraft(raw)!;
    if (!v.ok) continue;
    const d = v.validation.normalized;
    if ((idCounts.get(d.id) ?? 0) === 1 && !seenUnique.has(d.id)) {
      seenUnique.add(d.id);
      uniqueIndex.push({ id: d.id, kind: d.kind });
    }
  }

  // Collect invariant refs for continuity
  const invariantIds = new Set<string>();
  const continuityKindsPresent: ArtifactKind[] = [];

  for (let i = 0; i < input.drafts.length; i++) {
    const raw = input.drafts[i];
    const v = validateDraft(raw, uniqueIndex);
    if (!v.ok) {
      return invalidInput(`drafts[${i}] is malformed`, meta, v.issues);
    }
    const d = v.validation.normalized;
    const findings = [...v.validation.findings];

    if ((idCounts.get(d.id) ?? 0) > 1) {
      findings.push({
        code: "DUPLICATE_ID",
        status: "fail",
        path: "id",
        message: `Duplicate artifact id ${d.id}`,
        artifactId: d.id,
      });
    }

    // References targeting a duplicated id fail
    const refIds: string[] = [];
    if (d.invariantPropositionRef) refIds.push(d.invariantPropositionRef);
    const data = d.data as Record<string, unknown>;
    for (const key of ["nextContainerRef", "containerRef"]) {
      if (typeof data[key] === "string") refIds.push(data[key] as string);
    }
    if (
      typeof data["typedRefs"] === "object" &&
      data["typedRefs"] !== null &&
      !Array.isArray(data["typedRefs"])
    ) {
      for (const v of Object.values(data["typedRefs"] as Record<string, unknown>)) {
        if (typeof v === "string") refIds.push(v);
      }
    }
    for (const rid of refIds) {
      if ((idCounts.get(rid) ?? 0) > 1) {
        findings.push({
          code: "DUPLICATE_REFERENCE_TARGET",
          status: "fail",
          path: "references",
          message: `Reference target ${rid} is duplicated in the bundle`,
          artifactId: d.id,
        });
      }
    }

    if (KINDS_REQUIRING_INVARIANT_FOR_AUDIT_READY.includes(d.kind)) {
      continuityKindsPresent.push(d.kind);
      const typedInv =
        typeof data["typedRefs"] === "object" &&
        data["typedRefs"] !== null &&
        typeof (data["typedRefs"] as Record<string, unknown>)[
          "invariantPropositionRef"
        ] === "string"
          ? ((data["typedRefs"] as Record<string, unknown>)[
              "invariantPropositionRef"
            ] as string)
          : undefined;
      if (d.invariantPropositionRef) {
        invariantIds.add(d.invariantPropositionRef);
      } else if (typedInv !== undefined) {
        invariantIds.add(typedInv);
      } else {
        findings.push({
          code: "INVARIANT_CONTINUITY_MISSING",
          status: "unknown",
          path: "invariantPropositionRef",
          message:
            "Missing invariant-proposition reference for cross-container continuity",
          artifactId: d.id,
        });
      }
    }

    const status = aggregateStatus(findings);
    const readiness =
      v.validation.readiness &&
      (idCounts.get(d.id) ?? 0) === 1 &&
      !findings.some((f) => f.status === "fail");

    parsed.push({
      draft: d,
      findings: sortFindings(findings),
      readiness,
      status,
    });
  }

  // Conflicting invariant IDs across continuity kinds → fail
  if (invariantIds.size > 1) {
    aggregate.push({
      code: "INVARIANT_CONTINUITY_CONFLICT",
      status: "fail",
      path: "invariantPropositionRef",
      message: `Conflicting invariant-proposition ids: ${[...invariantIds].sort().join(", ")}`,
    });
  }

  const artifacts: ArtifactAuditCheck[] = parsed.map((p) => ({
    id: p.draft.id,
    kind: p.draft.kind,
    findings: p.findings,
    status: p.status,
    readiness: p.readiness && aggregate.every((f) => f.status !== "fail"),
  }));

  for (const a of artifacts) {
    aggregate.push(...a.findings);
  }

  const findings = sortFindings(aggregate);
  const status = aggregateStatus(findings);
  const readiness =
    status !== "fail" &&
    status !== "unknown" &&
    artifacts.every((a) => a.readiness) &&
    (continuityKindsPresent.length === 0 || invariantIds.size === 1);

  // Missing invariant continuity → unknown / not ready (already in findings)
  const finalReadiness =
    readiness &&
    !findings.some(
      (f) =>
        f.code === "INVARIANT_CONTINUITY_MISSING" ||
        f.code === "INVARIANT_CONTINUITY_CONFLICT",
    );

  return okResult(
    {
      artifacts,
      findings,
      status: aggregateStatus(findings),
      readiness: finalReadiness,
    },
    meta,
  );
}
