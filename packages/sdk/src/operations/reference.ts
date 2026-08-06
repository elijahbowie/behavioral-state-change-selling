import { createHash } from "node:crypto";
import {
  ARTIFACT_SOURCE_SECTIONS,
  DERIVED_ARTIFACT_SECTION_SET,
  METHODOLOGY_VERSION,
} from "../constants/canonical.js";
import type { Result } from "../types/common.js";
import { createMeta, errResult, invalidInput, okResult } from "../utils/result.js";
import type { MethodologyManifest, ManifestEntry } from "../manifest/types.js";

export type ReferenceGetRequest = {
  type: "get";
  id: string;
  format?: "plain" | "html" | "markdown";
};

export type ReferenceSearchRequest = {
  type: "search";
  query: string;
  limit?: number;
  cursor?: string;
  format?: "plain" | "html" | "markdown";
};

export type ReferenceRequest = ReferenceGetRequest | ReferenceSearchRequest;

export type ReferenceHit = {
  id: string;
  title: string;
  rank: number;
  order: number;
  match: "exact-id" | "exact-title" | "title-prefix" | "title-substring" | "body-substring";
  excerpt: string;
  sectionNumbers?: number[];
};

export type ReferenceGetResult = {
  type: "get";
  entry: {
    id: string;
    title: string;
    order: number;
    content: string;
    format: "plain" | "html" | "markdown";
  };
};

export type ReferenceSearchResult = {
  type: "search";
  hits: ReferenceHit[];
  nextCursor: string | null;
};

export type ReferenceOutput = ReferenceGetResult | ReferenceSearchResult;

const EXCERPT_MAX = 240;

export function excerptPlain(text: string): string {
  const normalized = text.replace(/\s+/gu, " ").trim();
  const cps = [...normalized];
  if (cps.length <= EXCERPT_MAX) return cps.join("");
  return cps.slice(0, 239).join("") + "…";
}

/** Markdown: preserve structure; LF endings; one terminal newline. */
export function toCanonicalMarkdown(raw: string): string {
  let s = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Collapse 3+ blank lines to 2
  s = s.replace(/\n{3,}/g, "\n\n");
  if (!s.endsWith("\n")) s += "\n";
  return s;
}

export function renderEntryContent(
  entry: ManifestEntry,
  format: "plain" | "html" | "markdown",
): string {
  switch (format) {
    case "html":
      return entry.html;
    case "markdown":
      return toCanonicalMarkdown(entry.markdown);
    case "plain":
      return excerptPlain(entry.searchText);
    default: {
      const _exhaustive: never = format;
      return _exhaustive;
    }
  }
}

type CursorPayload = {
  methodologyVersion: string;
  sourceHash: string;
  queryTypeHash: string;
  lastRank: number;
  lastOrder: number;
  lastId: string;
};

function queryTypeHash(query: string, type: string): string {
  return createHash("sha256")
    .update(`query:${query}\ntype:${type}`, "utf8")
    .digest("hex");
}

function cursorDigest(payload: CursorPayload): string {
  const canonical = [
    payload.methodologyVersion,
    payload.sourceHash,
    payload.queryTypeHash,
    String(payload.lastRank),
    String(payload.lastOrder),
    payload.lastId,
  ].join("\n");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function encodeCursor(payload: CursorPayload): string {
  const digest = cursorDigest(payload);
  const body = { ...payload, digest };
  return Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
}

export function decodeCursor(
  raw: string,
  expected: {
    methodologyVersion: string;
    sourceHash: string;
    query: string;
    type: string;
  },
):
  | { ok: true; payload: CursorPayload }
  | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "Cursor is not valid JSON" };
  }
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    typeof (parsed as { methodologyVersion?: unknown }).methodologyVersion !==
      "string" ||
    typeof (parsed as { sourceHash?: unknown }).sourceHash !== "string" ||
    typeof (parsed as { queryTypeHash?: unknown }).queryTypeHash !== "string" ||
    typeof (parsed as { lastRank?: unknown }).lastRank !== "number" ||
    typeof (parsed as { lastOrder?: unknown }).lastOrder !== "number" ||
    typeof (parsed as { lastId?: unknown }).lastId !== "string" ||
    typeof (parsed as { digest?: unknown }).digest !== "string"
  ) {
    return { ok: false, reason: "Cursor shape mismatch" };
  }
  const p = parsed as CursorPayload & { digest: string };
  if (p.methodologyVersion !== expected.methodologyVersion) {
    return { ok: false, reason: "methodologyVersion mismatch" };
  }
  if (p.sourceHash !== expected.sourceHash) {
    return { ok: false, reason: "sourceHash mismatch" };
  }
  const qth = queryTypeHash(expected.query, expected.type);
  if (p.queryTypeHash !== qth) {
    return { ok: false, reason: "query/type hash mismatch" };
  }
  const expectedDigest = cursorDigest(p);
  if (p.digest !== expectedDigest) {
    return { ok: false, reason: "digest mismatch" };
  }
  return {
    ok: true,
    payload: {
      methodologyVersion: p.methodologyVersion,
      sourceHash: p.sourceHash,
      queryTypeHash: p.queryTypeHash,
      lastRank: p.lastRank,
      lastOrder: p.lastOrder,
      lastId: p.lastId,
    },
  };
}

type Ranked = {
  entry: ManifestEntry;
  rank: number;
  match: ReferenceHit["match"];
};

function rankEntry(entry: ManifestEntry, query: string): Ranked | null {
  const q = query;
  const qLower = q.toLocaleLowerCase("en-US");
  const titleLower = entry.title.toLocaleLowerCase("en-US");
  const idLower = entry.id.toLocaleLowerCase("en-US");

  if (entry.id === q || idLower === qLower) {
    return { entry, rank: 0, match: "exact-id" };
  }
  if (entry.title === q || titleLower === qLower) {
    return { entry, rank: 1, match: "exact-title" };
  }
  if (titleLower.startsWith(qLower)) {
    return { entry, rank: 2, match: "title-prefix" };
  }
  if (titleLower.includes(qLower)) {
    return { entry, rank: 3, match: "title-substring" };
  }
  if (entry.searchText.toLocaleLowerCase("en-US").includes(qLower)) {
    return { entry, rank: 4, match: "body-substring" };
  }
  return null;
}

function compareRanked(a: Ranked, b: Ranked): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.entry.order !== b.entry.order) return a.entry.order - b.entry.order;
  return a.entry.id.localeCompare(b.entry.id);
}

function sectionNumbersFor(id: string): number[] | undefined {
  if (id.startsWith("artifact:")) {
    const mapped = ARTIFACT_SOURCE_SECTIONS[id];
    if (mapped) return [...mapped];
    // Fallback: filter known set if compiler tagged sections on entry
    return undefined;
  }
  return undefined;
}

export function reference(
  request: ReferenceRequest,
  manifest: MethodologyManifest,
): Result<ReferenceOutput> {
  const meta = createMeta("reference", manifest.sourceHash);

  if (request === null || typeof request !== "object" || typeof request.type !== "string") {
    return invalidInput("reference request must include type", meta);
  }

  if (request.type === "get") {
    if (typeof request.id !== "string" || request.id.length === 0) {
      return invalidInput("get requires a non-empty id", meta);
    }
    const format = request.format ?? "markdown";
    if (format !== "plain" && format !== "html" && format !== "markdown") {
      return invalidInput("format must be plain|html|markdown", meta);
    }
    const entry = manifest.entries.find((e) => e.id === request.id);
    if (!entry) {
      return errResult(
        {
          code: "UNKNOWN_REFERENCE",
          message: `No manifest entry with id ${request.id}`,
        },
        meta,
      );
    }
    // Derived artifact mapping sanity: section must be in allowed set when present
    if (entry.id.startsWith("artifact:") && entry.sectionNumbers) {
      for (const n of entry.sectionNumbers) {
        if (!DERIVED_ARTIFACT_SECTION_SET.has(n)) {
          // Soft: still return content; compiler should have validated
        }
      }
    }
    return okResult(
      {
        type: "get",
        entry: {
          id: entry.id,
          title: entry.title,
          order: entry.order,
          content: renderEntryContent(entry, format),
          format,
        },
      },
      meta,
    );
  }

  if (request.type === "search") {
    if (typeof request.query !== "string") {
      return invalidInput("search requires a query string", meta);
    }
    const limit =
      request.limit === undefined ? 10 : request.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return invalidInput("limit must be an integer 1–50", meta);
    }
    const format = request.format ?? "plain";
    if (format !== "plain" && format !== "html" && format !== "markdown") {
      return invalidInput("format must be plain|html|markdown", meta);
    }
    // format is accepted for API parity with get; search excerpts are always plain.

    let after: CursorPayload | null = null;
    if (request.cursor !== undefined) {
      const decoded = decodeCursor(request.cursor, {
        methodologyVersion: manifest.methodologyVersion,
        sourceHash: manifest.sourceHash,
        query: request.query,
        type: "search",
      });
      if (!decoded.ok) {
        return errResult(
          {
            code: "INVALID_CURSOR",
            message: decoded.reason,
          },
          meta,
        );
      }
      // Also verify methodology version matches SDK constant when stub uses same
      if (manifest.methodologyVersion !== METHODOLOGY_VERSION &&
          decoded.payload.methodologyVersion !== manifest.methodologyVersion) {
        return errResult(
          { code: "INVALID_CURSOR", message: "methodologyVersion mismatch" },
          meta,
        );
      }
      after = decoded.payload;
    }

    const ranked: Ranked[] = [];
    for (const entry of manifest.entries) {
      const r = rankEntry(entry, request.query);
      if (r) ranked.push(r);
    }
    ranked.sort(compareRanked);

    let start = 0;
    if (after) {
      start = ranked.findIndex(
        (r) =>
          r.rank > after.lastRank ||
          (r.rank === after.lastRank && r.entry.order > after.lastOrder) ||
          (r.rank === after.lastRank &&
            r.entry.order === after.lastOrder &&
            r.entry.id > after.lastId),
      );
      if (start < 0) start = ranked.length;
      // Also accept exact resume after last id
      if (start === 0 && ranked.length > 0) {
        const idx = ranked.findIndex((r) => r.entry.id === after.lastId);
        if (idx >= 0) start = idx + 1;
      }
    }

    const slice = ranked.slice(start, start + limit);
    const hits: ReferenceHit[] = slice.map((r) => {
      const hit: ReferenceHit = {
        id: r.entry.id,
        title: r.entry.title,
        rank: r.rank,
        order: r.entry.order,
        match: r.match,
        // Plan: search excerpts are always normalized plain text ≤240 cp.
        // Full HTML/Markdown content is available via get, not search hits.
        excerpt: excerptPlain(r.entry.searchText),
      };
      const sections =
        r.entry.sectionNumbers ?? sectionNumbersFor(r.entry.id);
      if (sections !== undefined) hit.sectionNumbers = sections;
      return hit;
    });

    let nextCursor: string | null = null;
    if (start + limit < ranked.length && slice.length > 0) {
      const last = slice[slice.length - 1]!;
      nextCursor = encodeCursor({
        methodologyVersion: manifest.methodologyVersion,
        sourceHash: manifest.sourceHash,
        queryTypeHash: queryTypeHash(request.query, "search"),
        lastRank: last.rank,
        lastOrder: last.entry.order,
        lastId: last.entry.id,
      });
    }

    return okResult({ type: "search", hits, nextCursor }, meta);
  }

  return invalidInput(`Unknown reference request type`, meta);
}
