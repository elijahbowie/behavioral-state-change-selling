import type {
  Finding,
  FindingStatus,
  Issue,
  Meta,
  Result,
  ResultError,
  Warning,
} from "../types/common.js";
import { METHODOLOGY_VERSION } from "../constants/canonical.js";
import { MANIFEST_SOURCE_SHA256 } from "../generated/manifest-meta.js";

export function createMeta(
  operation: Meta["operation"],
  sourceHash: string = MANIFEST_SOURCE_SHA256,
): Meta {
  return {
    methodologyVersion: METHODOLOGY_VERSION,
    operation,
    sourceHash,
  };
}

export function okResult<T>(
  data: T,
  meta: Meta,
  warnings: Warning[] = [],
): Result<T> {
  return { ok: true, data, warnings, meta };
}

export function errResult<T>(
  error: ResultError,
  meta: Meta,
  warnings: Warning[] = [],
): Result<T> {
  return { ok: false, error, warnings, meta };
}

export function invalidInput(
  message: string,
  meta: Meta,
  issues?: Issue[],
): Result<never> {
  const error: ResultError = { code: "INVALID_INPUT", message };
  if (issues !== undefined && issues.length > 0) {
    error.issues = issues;
  }
  return errResult(error, meta);
}

/** Status precedence: fail > unknown > pass. */
export function aggregateStatus(
  findings: readonly Finding[],
): FindingStatus {
  let hasUnknown = false;
  for (const f of findings) {
    if (f.status === "fail") return "fail";
    if (f.status === "unknown") hasUnknown = true;
  }
  return hasUnknown ? "unknown" : "pass";
}

/** Canonical finding sort: status severity, then code, path, message, artifactId. */
export function compareFindings(a: Finding, b: Finding): number {
  const statusRank: Record<FindingStatus, number> = {
    fail: 0,
    unknown: 1,
    pass: 2,
  };
  const s = statusRank[a.status] - statusRank[b.status];
  if (s !== 0) return s;
  const c = a.code.localeCompare(b.code);
  if (c !== 0) return c;
  const p = a.path.localeCompare(b.path);
  if (p !== 0) return p;
  const m = a.message.localeCompare(b.message);
  if (m !== 0) return m;
  return (a.artifactId ?? "").localeCompare(b.artifactId ?? "");
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(compareFindings);
}
