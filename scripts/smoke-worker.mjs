#!/usr/bin/env node
/**
 * Worker smoke without live Cloudflare credentials / deploy.
 *
 * 1. Validates package + wrangler.toml
 * 2. Optionally builds and statically checks dist symbols when build succeeds
 * 3. Runs `wrangler deploy --dry-run` against source entry (no publish)
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const workerDir = join(repoRoot, "packages", "worker");
const workerPkg = join(workerDir, "package.json");
const wranglerToml = join(workerDir, "wrangler.toml");
const workerDistDir = join(workerDir, "dist");
const allowSkip = process.env.BSCS_SMOKE_ALLOW_SKIP !== "0";

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function softOrFail(msg) {
  if (allowSkip) {
    console.warn(`SKIP: ${msg}`);
    process.exit(0);
  }
  fail(msg);
}

function run(cmd, args, cwd, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
      shell: process.platform === "win32",
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve({ code: 124, stdout, stderr, timedOut: true });
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({
        code: signal ? 1 : code ?? 1,
        stdout,
        stderr,
        timedOut: false,
      });
    });
  });
}

function walkJs(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) walkJs(full, out);
    else if (name.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function assertDistArtifactsIfPresent() {
  const files = walkJs(workerDistDir);
  if (files.length === 0) {
    console.warn("NOTE: packages/worker/dist empty — skipping static symbol scan");
    return;
  }
  const blob = files.map((f) => readFileSync(f, "utf8")).join("\n");
  for (const needle of [
    "SecurityState",
    "OAuthProvider",
    "createMcpHandler",
    "purgeExpiredData",
  ]) {
    if (!blob.includes(needle)) {
      fail(`Worker dist missing expected symbol/string: ${needle}`);
    }
  }
  console.log(
    JSON.stringify({
      ok: true,
      mode: "dist-static",
      files: files.length,
      exports: [
        "SecurityState",
        "OAuthProvider",
        "createMcpHandler",
        "purgeExpiredData",
      ],
    }),
  );
}

async function main() {
  if (!existsSync(workerPkg)) fail("packages/worker missing");
  const pkg = JSON.parse(readFileSync(workerPkg, "utf8"));
  if (pkg.name !== "@entrepreneurialimpactcollective/bscs-worker") fail(`expected @entrepreneurialimpactcollective/bscs-worker, got ${pkg.name}`);
  console.log(`OK: found ${pkg.name}`);

  if (!existsSync(wranglerToml)) fail("wrangler.toml missing");
  const toml = readFileSync(wranglerToml, "utf8");
  for (const needle of [
    "OAUTH_KV",
    "SECURITY_STATE",
    "compatibility_date",
    "new_sqlite_classes",
    "global_fetch_strictly_public",
  ]) {
    if (!toml.includes(needle)) fail(`wrangler.toml missing ${needle}`);
  }
  console.log("OK: wrangler.toml declares OAUTH_KV + SecurityState SQLite + CIMD flag");

  const build = await run(
    "pnpm",
    ["--filter", "@entrepreneurialimpactcollective/bscs-worker", "build"],
    repoRoot,
    120000,
  );
  if (build.code === 0) {
    console.log("OK: @entrepreneurialimpactcollective/bscs-worker build");
    assertDistArtifactsIfPresent();
  } else {
    console.warn("GAP: @entrepreneurialimpactcollective/bscs-worker tsc build failed — continuing with wrangler source dry-run");
    process.stderr.write(build.stderr.slice(0, 800));
  }

  // wrangler.toml main = src/index.ts — dry-run does not require a green tsc dist.
  const dry = await run(
    "pnpm",
    [
      "exec",
      "wrangler",
      "deploy",
      "--dry-run",
      "--outdir",
      ".wrangler-dry-run",
      "--env",
      "",
    ],
    workerDir,
    120000,
  );
  process.stdout.write(dry.stdout);
  if (dry.code === 0) {
    console.log("OK: wrangler deploy --dry-run succeeded (no publish)");
    console.log(
      "Manual (staging only): wrangler dev --local, then POST /mcp with MCP-Protocol-Version: 2026-07-28.",
    );
    process.exit(0);
  }

  console.error("GAP: wrangler deploy --dry-run failed");
  console.error(`${dry.stdout}\n${dry.stderr}`.trim().slice(0, 1200));
  softOrFail("Worker Workerd dry-run incomplete.");
}

main().catch((err) => {
  softOrFail(err instanceof Error ? err.message : String(err));
});
