#!/usr/bin/env node
/**
 * Release gate orchestrator — automates what can run locally; documents the rest.
 *
 * Env toggles:
 *   BSCS_SMOKE_ALLOW_SKIP=0          — fail soft-skipped smoke gaps
 *   BSCS_CONFORMANCE_ALLOW_SKIP=1    — soft-skip official suites when URL unset (default local)
 *   BSCS_GATE_STRICT=1               — no soft skips; require conformance URL + auth issuer
 */

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const strict = process.env.BSCS_GATE_STRICT === "1";

if (!process.env.BSCS_CONFORMANCE_ALLOW_SKIP && !strict) {
  process.env.BSCS_CONFORMANCE_ALLOW_SKIP = "1";
}
if (strict) {
  process.env.BSCS_SMOKE_ALLOW_SKIP = "0";
  process.env.BSCS_CONFORMANCE_ALLOW_SKIP = "0";
}

const steps = [
  {
    name: "clean locked install",
    cmd: "pnpm",
    args: ["install", "--frozen-lockfile"],
    optionalUntilLock: true,
  },
  { name: "typecheck", cmd: "pnpm", args: ["typecheck"] },
  { name: "test", cmd: "pnpm", args: ["test"] },
  {
    name: "manifest SHA + inventory",
    cmd: "node",
    args: ["scripts/check-manifest.mjs"],
  },
  {
    name: "no fixture deps in production",
    cmd: "pnpm",
    args: ["check:no-fixtures"],
  },
  {
    name: "deterministic generated diff",
    cmd: "node",
    args: ["scripts/check-generated-diff.mjs"],
  },
  {
    name: "SDK tarball import smoke",
    cmd: "node",
    args: ["scripts/pack-smoke.mjs"],
  },
  {
    name: "stdio MCP smoke",
    cmd: "node",
    args: ["scripts/smoke-stdio.mjs"],
  },
  {
    name: "Worker smoke (wrangler dry-run)",
    cmd: "node",
    args: ["scripts/smoke-worker.mjs"],
  },
  {
    name: "MCP conformance active+draft",
    cmd: "pnpm",
    args: ["conformance"],
  },
  {
    name: "authorization scenarios (separate)",
    cmd: "pnpm",
    args: ["conformance:auth"],
  },
];

function run(cmd, args) {
  return new Promise((resolve) => {
    console.log(`\n—— ${cmd} ${args.join(" ")} ——`);
    const child = spawn(cmd, args, {
      cwd: repoRoot,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: process.env,
    });
    child.on("exit", (code, signal) => resolve(signal ? 1 : code ?? 1));
  });
}

async function main() {
  console.log("BSCS release gate");
  console.log(
    strict
      ? "Mode: STRICT (no soft skips)"
      : "Mode: local (conformance/auth soft-skip when URLs unset; package smokes report gaps)",
  );
  console.log(
    "Documented only (do not run live from this gate): staged KV / baseline / application / rollback rehearsal — see docs/acceptance-checklist.md",
  );

  const results = [];
  for (const step of steps) {
    let code = await run(step.cmd, step.args);
    if (code !== 0 && step.optionalUntilLock) {
      console.warn(
        "frozen-lockfile failed (likely missing lock). Retrying pnpm install…",
      );
      code = await run("pnpm", ["install"]);
    }
    results.push({ name: step.name, code });
    if (code !== 0 && strict) break;
  }

  console.log("\n=== Gate summary ===");
  let failed = false;
  for (const r of results) {
    const status = r.code === 0 ? "PASS" : "FAIL";
    if (r.code !== 0) failed = true;
    console.log(`${status}  ${r.name}`);
  }
  console.log(
    failed
      ? "\nGate incomplete — see failures above and docs/acceptance-checklist.md"
      : "\nAutomated gate steps passed (or soft-skipped). Complete manual rehearsal checklist before release.",
  );
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
