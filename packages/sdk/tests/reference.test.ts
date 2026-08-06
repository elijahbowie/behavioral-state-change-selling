import { describe, it, expect } from "vitest";
import {
  reference,
  excerptPlain,
  toCanonicalMarkdown,
  encodeCursor,
  decodeCursor,
} from "../src/operations/reference.js";
import { MANIFEST, loadManifest } from "../src/manifest/loadManifest.js";
import {
  MANIFEST_SOURCE_SHA256,
  METHODOLOGY_VERSION,
} from "../src/generated/manifest-meta.js";
import { createHash } from "node:crypto";
import type { MethodologyManifest } from "../src/manifest/types.js";

describe("manifest integration", () => {
  it("loads real generated manifest with expected source hash", () => {
    const m = loadManifest();
    expect(m.sourceHash).toBe(
      "ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067",
    );
    expect(m.sourceSha256).toBe(MANIFEST_SOURCE_SHA256);
    expect(m.entries.length).toBeGreaterThan(0);
    expect(m.nodes.length).toBe(m.entries.length);
    expect(m.spine).toHaveLength(12);
    expect(m.ladder).toHaveLength(10);
    expect(m.artifactSchemas).toHaveLength(16);
    expect(m.sourceBase64url ?? m.sourceBytesBase64Url).toBeTruthy();
  });

  it("marks playbooks reference-only, not writable artifact kinds", () => {
    const playbooks = MANIFEST.nodes.filter((n) => n.kind === "playbook");
    expect(playbooks.length).toBe(9);
    for (const p of playbooks) {
      expect(p.content.referenceOnly).toBe(true);
    }
    expect(MANIFEST.artifactSchemas.some((s) => s.kind === "playbook")).toBe(
      false,
    );
  });
});

describe("reference — HTML exact decoded spans", () => {
  it("each artifact:<kind> get returns non-empty html and markdown (exact identity)", () => {
    const artifacts = MANIFEST.entries.filter((e) =>
      e.id.startsWith("artifact:"),
    );
    expect(artifacts).toHaveLength(16);
    for (const entry of artifacts) {
      expect(entry.html.length, `${entry.id} html`).toBeGreaterThan(0);
      expect(entry.markdown.length, `${entry.id} markdown`).toBeGreaterThan(0);
      expect(entry.searchText.length, `${entry.id} searchText`).toBeGreaterThan(
        0,
      );

      const html = reference(
        { type: "get", id: entry.id, format: "html" },
        MANIFEST,
      );
      expect(html.ok, `${entry.id} html get`).toBe(true);
      if (!html.ok || html.data.type !== "get") return;
      expect(html.data.entry.content).toBe(entry.html);
      expect(html.data.entry.content.length).toBeGreaterThan(0);

      const md = reference(
        { type: "get", id: entry.id, format: "markdown" },
        MANIFEST,
      );
      expect(md.ok, `${entry.id} markdown get`).toBe(true);
      if (!md.ok || md.data.type !== "get") return;
      expect(md.data.entry.content).toBe(toCanonicalMarkdown(entry.markdown));
      expect(md.data.entry.content.length).toBeGreaterThan(0);
      expect(md.data.entry.content.endsWith("\n")).toBe(true);
    }
  });

  it("returns exact entry.html for format html (identity)", () => {
    const samples = MANIFEST.entries
      .filter((e) => e.html.includes("<") && e.html.length > 100)
      .slice(0, 3);
    expect(samples.length).toBe(3);
    for (const entry of samples) {
      const r = reference(
        { type: "get", id: entry.id, format: "html" },
        MANIFEST,
      );
      expect(r.ok).toBe(true);
      if (!r.ok || r.data.type !== "get") return;
      expect(r.data.entry.content).toBe(entry.html);
      expect(r.data.entry.content).toContain("<");
    }
  });

  it("preserves <br> hard breaks from source HTML span", () => {
    const entry = MANIFEST.entries.find((e) => e.html.includes("<br"));
    expect(entry).toBeTruthy();
    const r = reference(
      { type: "get", id: entry!.id, format: "html" },
      MANIFEST,
    );
    expect(r.ok).toBe(true);
    if (!r.ok || r.data.type !== "get") return;
    expect(r.data.entry.content).toBe(entry!.html);
    expect(r.data.entry.content).toMatch(/<br\s*\/?>/i);
  });
});

describe("reference — Markdown structure preservation", () => {
  it("toCanonicalMarkdown: LF endings, one terminal newline, preserve constructs", () => {
    const raw = [
      "## Heading",
      "",
      "Paragraph with **bold**, *emphasis*, `code`, and [link](https://example.com/path).",
      "",
      "- item one",
      "  - nested item",
      "",
      "> blockquote line",
      "",
      "| Col A | Col B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "hard<br>break line",
      "",
      "",
      "",
      "after triple blank",
    ].join("\r\n");

    const out = toCanonicalMarkdown(raw);
    expect(out.includes("\r")).toBe(false);
    expect(out.endsWith("\n")).toBe(true);
    expect(out).toMatch(/^## Heading\n/);
    expect(out).toContain("**bold**");
    expect(out).toContain("*emphasis*");
    expect(out).toContain("`code`");
    expect(out).toContain("[link](https://example.com/path)");
    expect(out).toContain("- item one");
    expect(out).toContain("  - nested item");
    expect(out).toContain("> blockquote line");
    expect(out).toContain("| Col A | Col B |");
    expect(out).toContain("| --- | --- |");
    expect(out).toContain("hard<br>break line");
    // 3+ blank lines collapsed to at most 2
    expect(out).not.toMatch(/\n{3,}/);
  });

  it("get markdown from barrier table preserves GFM table, headings, emphasis, LF+terminal newline", () => {
    const entry = MANIFEST.entries.find(
      (e) => e.id === "9-the-primary-barrier-states",
    );
    expect(entry).toBeTruthy();
    const r = reference(
      { type: "get", id: entry!.id, format: "markdown" },
      MANIFEST,
    );
    expect(r.ok).toBe(true);
    if (!r.ok || r.data.type !== "get") return;
    const md = r.data.entry.content;
    expect(md).toBe(toCanonicalMarkdown(entry!.markdown));
    expect(md.endsWith("\n")).toBe(true);
    expect(md.includes("\r")).toBe(false);
    expect(md).toMatch(/^#{1,6} /m);
    expect(md).toContain("| Current state |");
    expect(md).toContain("| --- |");
    expect(md).toContain("**Unaware**");
  });

  it("get markdown preserves lists and blockquotes from source parts", () => {
    const entry = MANIFEST.entries.find(
      (e) => e.id === "part-iii-specify-the-behavior",
    );
    expect(entry).toBeTruthy();
    const r = reference(
      { type: "get", id: entry!.id, format: "markdown" },
      MANIFEST,
    );
    expect(r.ok).toBe(true);
    if (!r.ok || r.data.type !== "get") return;
    const md = r.data.entry.content;
    expect(md).toMatch(/^- /m);
    expect(md).toMatch(/^> /m);
    expect(md).toContain("**[");
    expect(md.endsWith("\n")).toBe(true);
  });

  it("search excerpts are always plain text ≤240 cp (even when format=markdown)", () => {
    const mini: MethodologyManifest = {
      ...MANIFEST,
      entries: [
        {
          id: "fixture-md",
          title: "Fixture MD",
          order: 0,
          searchText: "fixture searchable body with ## markers",
          html: "<h2>Fixture</h2><br/>",
          markdown: "## Fixture\n\n- a\n- b\n\n| x | y |\n| --- | --- |\n| 1 | 2 |\n",
        },
      ],
    };
    const r = reference(
      { type: "search", query: "Fixture MD", format: "markdown", limit: 1 },
      mini,
    );
    expect(r.ok).toBe(true);
    if (!r.ok || r.data.type !== "search") return;
    expect(r.data.hits[0]!.excerpt).toBe(
      excerptPlain("fixture searchable body with ## markers"),
    );
    expect(r.data.hits[0]!.excerpt).not.toContain("| --- |");
  });
});

describe("reference — get/search/cursor", () => {
  it("exact get by id", () => {
    const target = MANIFEST.entries.find((e) =>
      e.id.startsWith("artifact:behavior-specification"),
    );
    expect(target).toBeTruthy();
    const r = reference({ type: "get", id: target!.id, format: "html" }, MANIFEST);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.type).toBe("get");
    if (r.data.type !== "get") return;
    expect(r.data.entry.content).toBe(target!.html);
    expect(r.meta.sourceHash).toBe(MANIFEST_SOURCE_SHA256);
  });

  it("UNKNOWN_REFERENCE for missing id", () => {
    const r = reference({ type: "get", id: "no-such-id" }, MANIFEST);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("UNKNOWN_REFERENCE");
  });

  it("ranks exact title before substring", () => {
    const r = reference(
      { type: "search", query: "9. The primary barrier states", limit: 10 },
      MANIFEST,
    );
    expect(r.ok).toBe(true);
    if (!r.ok || r.data.type !== "search") return;
    expect(r.data.hits.length).toBeGreaterThan(0);
    expect(r.data.hits[0]!.match).toBe("exact-title");
    expect(r.data.hits[0]!.id).toBe("9-the-primary-barrier-states");
  });

  it("excerpts plain text at 240 code points", () => {
    const long = "字".repeat(300);
    const ex = excerptPlain(long);
    expect([...ex].length).toBe(240);
    expect(ex.endsWith("…")).toBe(true);
  });

  it("paginates with cursor; tampering yields INVALID_CURSOR", () => {
    const first = reference(
      { type: "search", query: "state", limit: 2 },
      MANIFEST,
    );
    expect(first.ok).toBe(true);
    if (!first.ok || first.data.type !== "search") return;
    expect(first.data.nextCursor).toBeTruthy();

    const second = reference(
      {
        type: "search",
        query: "state",
        limit: 2,
        cursor: first.data.nextCursor!,
      },
      MANIFEST,
    );
    expect(second.ok).toBe(true);
    if (!second.ok || second.data.type !== "search") return;
    expect(second.data.hits[0]?.id).not.toBe(first.data.hits[0]?.id);

    const bad = reference(
      {
        type: "search",
        query: "state",
        limit: 2,
        cursor: first.data.nextCursor!.replace(/.$/, "x"),
      },
      MANIFEST,
    );
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.error.code).toBe("INVALID_CURSOR");
  });

  it("cursor query mismatch is INVALID_CURSOR", () => {
    const qth = createHash("sha256")
      .update("query:alpha\ntype:search", "utf8")
      .digest("hex");
    const cursor = encodeCursor({
      methodologyVersion: METHODOLOGY_VERSION,
      sourceHash: MANIFEST_SOURCE_SHA256,
      queryTypeHash: qth,
      lastRank: 0,
      lastOrder: 0,
      lastId: "x",
    });
    const decoded = decodeCursor(cursor, {
      methodologyVersion: METHODOLOGY_VERSION,
      sourceHash: MANIFEST_SOURCE_SHA256,
      query: "beta",
      type: "search",
    });
    expect(decoded.ok).toBe(false);

    const r = reference(
      { type: "search", query: "beta", cursor, limit: 1 },
      MANIFEST,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("INVALID_CURSOR");
  });

  it("ranks exact-id before title-prefix before body-substring; ties by order then id", () => {
    const mini: MethodologyManifest = {
      ...MANIFEST,
      entries: [
        {
          id: "alpha-body",
          title: "Unrelated Alpha",
          order: 2,
          searchText: "needle appears in body only",
          html: "<p>x</p>",
          markdown: "x\n",
        },
        {
          id: "needle",
          title: "Exact Id Target",
          order: 9,
          searchText: "other",
          html: "<p>y</p>",
          markdown: "y\n",
        },
        {
          id: "needle-prefix-b",
          title: "Needle Prefix B",
          order: 1,
          searchText: "z",
          html: "<p>z</p>",
          markdown: "z\n",
        },
        {
          id: "needle-prefix-a",
          title: "Needle Prefix A",
          order: 1,
          searchText: "z",
          html: "<p>z</p>",
          markdown: "z\n",
        },
      ],
    };
    const byId = reference({ type: "search", query: "needle", limit: 10 }, mini);
    expect(byId.ok).toBe(true);
    if (!byId.ok || byId.data.type !== "search") return;
    expect(byId.data.hits[0]!.match).toBe("exact-id");
    expect(byId.data.hits[0]!.id).toBe("needle");

    const byPrefix = reference(
      { type: "search", query: "Needle Prefix", limit: 10 },
      mini,
    );
    expect(byPrefix.ok).toBe(true);
    if (!byPrefix.ok || byPrefix.data.type !== "search") return;
    expect(byPrefix.data.hits[0]!.match).toBe("title-prefix");
    // Same order → tie-break by id
    expect(byPrefix.data.hits.map((h) => h.id)).toEqual([
      "needle-prefix-a",
      "needle-prefix-b",
    ]);

    const byBody = reference(
      { type: "search", query: "appears in body", limit: 10 },
      mini,
    );
    expect(byBody.ok).toBe(true);
    if (!byBody.ok || byBody.data.type !== "search") return;
    expect(byBody.data.hits[0]!.match).toBe("body-substring");
    expect(byBody.data.hits[0]!.id).toBe("alpha-body");
  });
});
