import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  ARTIFACT_KINDS,
  DERIVED_ARTIFACT_OWNERS,
  EXPECTED_INVENTORY,
  InventoryError,
  Utf16ByteIndex,
  compileMethodology,
  excerptPlainText,
  fromBase64Url,
  htmlFragmentToMarkdown,
  sha256Hex,
  toBase64Url,
} from "../src/index.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const SOURCE_PATH = path.join(repoRoot, "behavioral_state_change_selling.html");

function loadSource(): Buffer {
  return readFileSync(SOURCE_PATH);
}

describe("golden inventory", () => {
  it("matches expected counts for the canonical HTML", () => {
    const manifest = compileMethodology(loadSource());
    expect(manifest.inventory).toEqual({ ...EXPECTED_INVENTORY });
    expect(manifest.spine).toHaveLength(12);
    expect(manifest.ladder).toHaveLength(10);
    expect(manifest.artifactSchemas).toHaveLength(16);
    expect(manifest.derivedArtifacts).toHaveLength(16);
  });

  it("marks playbooks as reference-only (not writable artifact kinds)", () => {
    const manifest = compileMethodology(loadSource());
    const playbooks = manifest.nodes.filter((n) => n.kind === "playbook");
    expect(playbooks).toHaveLength(9);
    for (const pb of playbooks) {
      expect(pb.content["referenceOnly"]).toBe(true);
      expect(pb.content["writableArtifactKind"]).toBeNull();
    }
    expect(ARTIFACT_KINDS.includes("playbook" as never)).toBe(false);
  });
});

describe("byte spans and hashes", () => {
  it("embeds unpadded base64url provenance matching original bytes", () => {
    const bytes = loadSource();
    const manifest = compileMethodology(bytes);
    expect(manifest.sourceSha256).toBe(sha256Hex(bytes));
    expect(manifest.sourceSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(manifest.sourceBytesBase64Url).not.toMatch(/[=+/]/u);
    const roundTrip = fromBase64Url(manifest.sourceBytesBase64Url);
    expect(Buffer.compare(roundTrip, bytes)).toBe(0);
    expect(toBase64Url(bytes)).toBe(manifest.sourceBytesBase64Url);
  });

  it("produces spans whose hashes match sliced source bytes", () => {
    const bytes = loadSource();
    const manifest = compileMethodology(bytes);
    for (const node of manifest.nodes) {
      const slice = bytes.subarray(node.span.start, node.span.end);
      expect(node.span.sha256).toBe(sha256Hex(slice));
      expect(node.span.start).toBeGreaterThanOrEqual(0);
      expect(node.span.end).toBeLessThanOrEqual(bytes.length);
      expect(node.span.end).toBeGreaterThanOrEqual(node.span.start);
    }
  });

  it("maps UTF-16 offsets through Utf16ByteIndex for ASCII and multi-byte", () => {
    const text = "aα😀b"; // 1 + 2 + 4 + 1 UTF-8 bytes; UTF-16 length 1+1+2+1=5
    const bytes = Buffer.from(text, "utf8");
    const index = new Utf16ByteIndex(bytes);
    expect(index.utf16Length).toBe(text.length);
    expect(index.toByteOffset(0)).toBe(0);
    expect(index.toByteOffset(1)).toBe(1); // after 'a'
    expect(index.toByteOffset(2)).toBe(3); // after α
    expect(index.toByteOffset(4)).toBe(7); // after 😀 (surrogate pair)
    expect(index.toByteOffset(5)).toBe(8); // after 'b'
    const span = index.span(2, 4);
    expect(Buffer.from(bytes.subarray(span.start, span.end)).toString("utf8")).toBe("😀");
  });
});

describe("derived artifact spans", () => {
  it("maps each artifact kind to its owning section/part span", () => {
    const bytes = loadSource();
    const manifest = compileMethodology(bytes);
    for (const kind of ARTIFACT_KINDS) {
      const derived = manifest.derivedArtifacts.find((d) => d.kind === kind);
      expect(derived).toBeDefined();
      const ownerRef = DERIVED_ARTIFACT_OWNERS[kind];
      if (ownerRef.partId) {
        expect(derived!.ownerId).toBe(ownerRef.partId);
      } else if (ownerRef.sectionNumbers?.length) {
        expect(
          derived!.ownerId.startsWith(`${ownerRef.sectionNumbers[0]}-`),
        ).toBe(true);
      }
      const slice = bytes.subarray(derived!.span.start, derived!.span.end);
      expect(derived!.span.sha256).toBe(sha256Hex(slice));
    }
  });

  it("populates non-empty html/markdown/searchText on flat artifact:* entries", () => {
    const bytes = loadSource();
    const manifest = compileMethodology(bytes);
    for (const kind of ARTIFACT_KINDS) {
      const id = `artifact:${kind}`;
      const entry = manifest.entries.find((e) => e.id === id);
      expect(entry, id).toBeDefined();
      expect(entry!.html.length, `${id} html`).toBeGreaterThan(0);
      expect(entry!.markdown.length, `${id} markdown`).toBeGreaterThan(0);
      expect(entry!.searchText.length, `${id} searchText`).toBeGreaterThan(0);
      expect(entry!.markdown.endsWith("\n"), `${id} terminal newline`).toBe(
        true,
      );
      // Exact decoded source span — no invented content
      const derived = manifest.derivedArtifacts.find((d) => d.id === id)!;
      const exact = Buffer.from(
        bytes.subarray(derived.span.start, derived.span.end),
      ).toString("utf8");
      expect(entry!.html).toBe(exact);
      const node = manifest.nodes.find((n) => n.id === id)!;
      expect(node.content["html"]).toBe(exact);
      expect(node.content["markdown"]).toBe(entry!.markdown);
    }
  });

  it("joins multi-section owners for decision-unit (sections 7–8)", () => {
    const bytes = loadSource();
    const manifest = compileMethodology(bytes);
    const entry = manifest.entries.find((e) => e.id === "artifact:decision-unit");
    expect(entry?.sectionNumbers).toEqual([7, 8]);
    const s7 = manifest.nodes.find((n) => n.id.startsWith("7-"));
    const s8 = manifest.nodes.find((n) => n.id.startsWith("8-"));
    expect(s7 && s8).toBeTruthy();
    const derived = manifest.derivedArtifacts.find(
      (d) => d.kind === "decision-unit",
    )!;
    expect(derived.span.start).toBe(Math.min(s7!.span.start, s8!.span.start));
    expect(derived.span.end).toBe(Math.max(s7!.span.end, s8!.span.end));
    expect(entry!.html).toContain(s7!.title);
    expect(entry!.html).toContain(s8!.title);
    expect(
      Buffer.from(
        bytes.subarray(derived.span.start, derived.span.end),
      ).toString("utf8"),
    ).toBe(entry!.html);
  });
});

describe("repeated headings", () => {
  it("keeps distinct node ids when subsection titles repeat across playbooks", () => {
    const manifest = compileMethodology(loadSource());
    const ids = new Set(manifest.nodes.map((n) => n.id));
    expect(ids.size).toBe(manifest.nodes.length);
    const playbooks = manifest.nodes.filter((n) => n.kind === "playbook");
    const withSignature = playbooks.filter((p) =>
      String(p.content["markdown"] ?? p.searchText).includes(
        "Current-state signature",
      ),
    );
    expect(withSignature.length).toBeGreaterThan(1);
  });
});

describe("non-BMP", () => {
  it("compiles HTML containing non-BMP characters with correct spans", () => {
    const emoji = "🎯";
    const html = `<!doctype html><html><body><article class="content">
<h2 class="part-heading" id="part-i-test">Part I: Test ${emoji}</h2>
<h3 class="section-heading" id="1-a-state-is-not-just-a-stage">1. A state ${emoji}</h3>
<p>Hello ${emoji} world</p>
</article></body></html>`;
    const bytes = Buffer.from(html, "utf8");
    const manifest = compileMethodology(bytes, { assertInventory: false });
    const part = manifest.nodes.find((n) => n.kind === "part");
    expect(part?.title).toContain(emoji);
    const slice = bytes.subarray(part!.span.start, part!.span.end).toString("utf8");
    expect(slice).toContain(emoji);
    expect(part!.span.sha256).toBe(
      sha256Hex(bytes.subarray(part!.span.start, part!.span.end)),
    );
  });
});

describe("CRLF / LF", () => {
  it("treats CRLF and LF as distinct byte sources (hashes differ when newlines differ)", () => {
    const lf = Buffer.from(
      "<!doctype html><html><body><article class=\"content\">\n<h2 class=\"part-heading\" id=\"part-i-x\">Part I: X</h2>\n</article></body></html>\n",
      "utf8",
    );
    const crlf = Buffer.from(
      lf.toString("utf8").replace(/\n/gu, "\r\n"),
      "utf8",
    );
    expect(sha256Hex(lf)).not.toBe(sha256Hex(crlf));
    const mLf = compileMethodology(lf, { assertInventory: false });
    const mCrlf = compileMethodology(crlf, { assertInventory: false });
    expect(mLf.sourceSha256).toBe(sha256Hex(lf));
    expect(mCrlf.sourceSha256).toBe(sha256Hex(crlf));
    expect(mLf.sourceSha256).not.toBe(mCrlf.sourceSha256);
  });
});

describe("source-mutation failure", () => {
  it("fails inventory when a part heading is removed", () => {
    const bytes = loadSource();
    const html = bytes.toString("utf8").replace(
      /<h2 class="part-heading" id="part-xxii-the-complete-methodology-in-one-statement">[\s\S]*?<\/h2>/u,
      "",
    );
    expect(() => compileMethodology(Buffer.from(html, "utf8"))).toThrow(
      InventoryError,
    );
  });

  it("fails inventory when a table is removed", () => {
    const bytes = loadSource();
    const html = bytes.toString("utf8").replace(/<table\b[\s\S]*?<\/table>/iu, "");
    expect(() => compileMethodology(Buffer.from(html, "utf8"))).toThrow(
      InventoryError,
    );
  });
});

describe("excerpts", () => {
  it("caps at 240 code points with ellipsis", () => {
    const long = "字".repeat(300);
    const ex = excerptPlainText(long);
    expect([...ex].length).toBe(240);
    expect(ex.endsWith("…")).toBe(true);
    expect(excerptPlainText("short")).toBe("short");
  });
});

describe("canonical Markdown", () => {
  it("preserves headings, lists, emphasis, tables, and terminal newline", () => {
    const html = `<h2>Title</h2><p>Hello <strong>world</strong></p><ul><li>One</li><li>Two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`;
    const md = htmlFragmentToMarkdown(html);
    expect(md).toContain("## Title\n");
    expect(md).toContain("**world**");
    expect(md).toContain("- One");
    expect(md).toContain("| A | B |");
    expect(md.endsWith("\n")).toBe(true);
  });
});
