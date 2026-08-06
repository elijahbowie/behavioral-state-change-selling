#!/usr/bin/env node
/**
 * Deterministic generated-manifest gate against live @entrepreneurialimpactcollective/bscs-compiler output.
 * Requires manifests to exist; fails hard on compile or hash drift.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const EXPECTED_SOURCE_SHA256 =
  "ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067";

const REQUIRED = [
  join(repoRoot, "packages", "sdk", "src", "generated", "manifest.json"),
  join(repoRoot, "packages", "manifest", "manifest.json"),
];

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: repoRoot,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("exit", (code, signal) => resolve(signal ? 1 : code ?? 1));
  });
}

async function main() {
  for (const p of REQUIRED) {
    if (!existsSync(p)) {
      console.error(`FAIL: required generated manifest missing: ${p}`);
      console.error("Run: pnpm compile:manifest");
      process.exit(1);
    }
  }

  const before = Object.fromEntries(
    REQUIRED.map((p) => [
      p,
      createHash("sha256").update(readFileSync(p)).digest("hex"),
    ]),
  );

  const code = await run("pnpm", ["compile:manifest"]);
  if (code !== 0) {
    console.error("FAIL: pnpm compile:manifest exited non-zero");
    process.exit(code);
  }

  let dirty = false;
  for (const p of REQUIRED) {
    if (!existsSync(p)) {
      console.error(`FAIL: missing after compile: ${p}`);
      dirty = true;
      continue;
    }
    const bytes = readFileSync(p);
    const after = createHash("sha256").update(bytes).digest("hex");
    if (after !== before[p]) {
      console.error(`FAIL: non-deterministic or dirty generated output: ${p}`);
      console.error(`  before ${before[p]}`);
      console.error(`  after  ${after}`);
      dirty = true;
    } else {
      console.log(`OK: stable ${p} (${after.slice(0, 12)}…)`);
    }

    const manifest = JSON.parse(bytes.toString("utf8"));
    const sha = manifest.sourceSha256 ?? manifest.sourceHash;
    if (sha !== EXPECTED_SOURCE_SHA256) {
      console.error(`FAIL: source SHA drifted in ${p}`);
      console.error(`  expected ${EXPECTED_SOURCE_SHA256}`);
      console.error(`  got      ${sha}`);
      dirty = true;
    }
  }

  process.exit(dirty ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
