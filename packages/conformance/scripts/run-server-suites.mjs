#!/usr/bin/env node
/**
 * Run official MCP server conformance suites against a fixture registrar.
 *
 * Env:
 *   BSCS_CONFORMANCE_URL  — Streamable HTTP MCP endpoint (required for real runs)
 *   BSCS_CONFORMANCE_ALLOW_SKIP=1 — exit 0 with skip message when URL unset (CI soft gate)
 *
 * Suites: active (default when no --suite), draft, or both when no flag.
 */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const require = createRequire(join(pkgRoot, "package.json"));

const DRAFT_COUNT = 19;
const EXPECTED_FAILURES = join(pkgRoot, "expected-failures.yml");
const OUTPUT_ROOT = join(pkgRoot, "results");

function resolveConformanceBin() {
  try {
    const pkgJson = require.resolve("@modelcontextprotocol/conformance/package.json");
    return join(dirname(pkgJson), "dist", "index.js");
  } catch {
    return null;
  }
}

function parseSuites(argv) {
  const idx = argv.indexOf("--suite");
  if (idx >= 0 && argv[idx + 1]) {
    return [argv[idx + 1]];
  }
  // Default release gate: both active and draft
  return ["active", "draft"];
}

function run(bin, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], {
      stdio: "inherit",
      env: process.env,
    });
    child.on("exit", (code, signal) => {
      resolve(signal ? 1 : code ?? 1);
    });
  });
}

async function main() {
  const url = process.env.BSCS_CONFORMANCE_URL;
  const allowSkip = process.env.BSCS_CONFORMANCE_ALLOW_SKIP === "1";
  const suites = parseSuites(process.argv.slice(2));
  const bin = resolveConformanceBin();

  if (!bin) {
    console.error(
      "FATAL: @modelcontextprotocol/conformance not installed. Run pnpm install from repo root.",
    );
    process.exit(1);
  }

  if (!url) {
    const msg = [
      "BSCS_CONFORMANCE_URL is unset.",
      "Start the test-only registrar: pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run registrar:start",
      "then: BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp pnpm conformance",
      "Note: registrar serves the six production tools; draft InputRequiredResult fixture tools are not registered yet.",
      `Draft suite must cover all ${DRAFT_COUNT} pinned draft scenarios with zero expected failures.`,
      "See packages/conformance/README.md",
    ].join("\n");
    if (allowSkip) {
      console.warn(`SKIP (soft gate): ${msg}`);
      process.exit(0);
    }
    console.error(msg);
    process.exit(1);
  }

  let failed = false;
  for (const suite of suites) {
    console.log(`\n=== MCP server conformance suite: ${suite} ===`);
    const code = await run(bin, [
      "server",
      "--url",
      url,
      "--suite",
      suite,
      "--expected-failures",
      EXPECTED_FAILURES,
      "--output-dir",
      join(OUTPUT_ROOT, suite),
      "--verbose",
    ]);
    if (code !== 0) failed = true;
  }

  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
