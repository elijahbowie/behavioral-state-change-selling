import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

const EXPECTED_SOURCE_SHA256 =
  "ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067";

const EXPECTED_INVENTORY = {
  parts: 22,
  sections: 45,
  tables: 12,
  playbooks: 9,
  modes: 4,
  spineRows: 12,
  ladderSteps: 10,
  containerFamilies: 7,
  briefs: 4,
  governingRules: 10,
  workedExampleContainers: 8,
};

function readPkg(name: string): { name: string; path: string } {
  const path = join(repoRoot, "packages", name, "package.json");
  expect(existsSync(path), path).toBe(true);
  const pkg = JSON.parse(readFileSync(path, "utf8")) as { name: string };
  return { name: pkg.name, path };
}

describe("live compiler manifest", () => {
  it("embeds expected source SHA and inventory in generated outputs", () => {
    const paths = [
      join(repoRoot, "packages", "sdk", "src", "generated", "manifest.json"),
      join(repoRoot, "packages", "manifest", "manifest.json"),
    ];
    for (const p of paths) {
      expect(existsSync(p), p).toBe(true);
      const manifest = JSON.parse(readFileSync(p, "utf8"));
      expect(manifest.sourceSha256 ?? manifest.sourceHash).toBe(
        EXPECTED_SOURCE_SHA256,
      );
      expect(manifest.inventory).toMatchObject(EXPECTED_INVENTORY);
    }

    const meta = readFileSync(
      join(repoRoot, "packages", "sdk", "src", "generated", "manifest-meta.ts"),
      "utf8",
    );
    expect(meta).toContain(EXPECTED_SOURCE_SHA256);
  });
});

describe("live workspace packages", () => {
  it("finds compiler, sdk, mcp, and worker package manifests", () => {
    expect(readPkg("compiler").name).toBe("@entrepreneurialimpactcollective/bscs-compiler");
    expect(readPkg("sdk").name).toBe("@entrepreneurialimpactcollective/bscs-sdk");
    expect(readPkg("mcp").name).toBe("@entrepreneurialimpactcollective/bscs-mcp");
    expect(readPkg("worker").name).toBe("@entrepreneurialimpactcollective/bscs-worker");
  });
});
