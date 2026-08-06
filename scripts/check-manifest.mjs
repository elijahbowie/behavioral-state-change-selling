#!/usr/bin/env node
/**
 * Hard gate: compiler-generated manifest SHA + inventory (live @entrepreneurialimpactcollective/bscs-compiler output).
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export const EXPECTED_SOURCE_SHA256 =
  "ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067";

export const EXPECTED_INVENTORY = {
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

const MANIFEST_PATHS = [
  join(repoRoot, "packages", "sdk", "src", "generated", "manifest.json"),
  join(repoRoot, "packages", "manifest", "manifest.json"),
];

const META_PATH = join(
  repoRoot,
  "packages",
  "sdk",
  "src",
  "generated",
  "manifest-meta.ts",
);

function main() {
  let failed = false;

  for (const p of MANIFEST_PATHS) {
    if (!existsSync(p)) {
      console.error(`FAIL: missing generated manifest: ${p}`);
      failed = true;
      continue;
    }
    const manifest = JSON.parse(readFileSync(p, "utf8"));
    const sha = manifest.sourceSha256 ?? manifest.sourceHash;
    if (sha !== EXPECTED_SOURCE_SHA256) {
      console.error(`FAIL: ${p} source SHA mismatch`);
      console.error(`  expected ${EXPECTED_SOURCE_SHA256}`);
      console.error(`  got      ${sha}`);
      failed = true;
    } else {
      console.log(`OK: ${p} source SHA ${sha.slice(0, 12)}…`);
    }

    const inv = manifest.inventory;
    if (!inv || typeof inv !== "object") {
      console.error(`FAIL: ${p} missing inventory`);
      failed = true;
      continue;
    }
    for (const [key, expected] of Object.entries(EXPECTED_INVENTORY)) {
      if (inv[key] !== expected) {
        console.error(
          `FAIL: ${p} inventory.${key}=${JSON.stringify(inv[key])} expected ${expected}`,
        );
        failed = true;
      }
    }
    if (!failed) {
      console.log(`OK: ${p} inventory counts`);
    }
  }

  if (!existsSync(META_PATH)) {
    console.error(`FAIL: missing ${META_PATH}`);
    failed = true;
  } else {
    const meta = readFileSync(META_PATH, "utf8");
    if (!meta.includes(EXPECTED_SOURCE_SHA256)) {
      console.error("FAIL: manifest-meta.ts does not embed expected source SHA");
      failed = true;
    } else {
      console.log("OK: manifest-meta.ts embeds source SHA");
    }
  }

  process.exit(failed ? 1 : 0);
}

main();
