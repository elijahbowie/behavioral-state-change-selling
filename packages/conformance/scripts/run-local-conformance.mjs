#!/usr/bin/env node
/**
 * Start test-only registrar, run official active + draft server suites,
 * tear down. Zero expected failures (empty expected-failures.yml).
 *
 * Usage:
 *   node scripts/run-local-conformance.mjs
 *   pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run conformance:local
 */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const repoRoot = join(pkgRoot, "..", "..");
const require = createRequire(join(pkgRoot, "package.json"));

const HOST = process.env.BSCS_REGISTRAR_HOST ?? "127.0.0.1";
const PORT = process.env.BSCS_REGISTRAR_PORT ?? "3921";
const URL = `http://${HOST}:${PORT}/mcp`;
const EXPECTED_FAILURES = join(pkgRoot, "expected-failures.yml");
const OUTPUT_ROOT = join(pkgRoot, "results");

function resolveConformanceBin() {
  const pkgJson = require.resolve(
    "@modelcontextprotocol/conformance/package.json",
  );
  return join(dirname(pkgJson), "dist", "index.js");
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      env: { ...process.env, ...opts.env },
      cwd: opts.cwd ?? pkgRoot,
      shell: process.platform === "win32",
    });
    child.on("exit", (code, signal) => {
      resolve({ code: signal ? 1 : code ?? 1, child });
    });
  });
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${HOST}:${PORT}/health`);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await sleep(200);
  }
  return false;
}

/** Fail fast if a stale registrar (or anything) already owns the port. */
async function assertPortFree() {
  try {
    const res = await fetch(`http://${HOST}:${PORT}/health`, {
      signal: AbortSignal.timeout(500),
    });
    if (res.ok) {
      console.error(
        `FAIL: ${HOST}:${PORT} already responds to /health — kill the stale registrar (lsof -iTCP:${PORT}) and retry`,
      );
      process.exit(1);
    }
  } catch {
    // Connection refused / timeout → port free enough to bind.
  }
}

/** Health alone is not enough — stale processes can answer /health while /mcp is broken. */
async function assertMcpResponds(timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "bscs-gate-probe", version: "0.0.0" },
    },
  });
  while (Date.now() < deadline) {
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body,
      });
      if (res.status > 0 && res.status < 500) return true;
    } catch {
      // retry
    }
    await sleep(200);
  }
  return false;
}

async function main() {
  const bin = resolveConformanceBin();
  console.log(`Starting test-only registrar on ${URL}`);

  await assertPortFree();

  const registrar = spawn(
    "pnpm",
    ["--filter", "@entrepreneurialimpactcollective/bscs-conformance", "run", "registrar:start"],
    {
      cwd: repoRoot,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        BSCS_REGISTRAR_HOST: HOST,
        BSCS_REGISTRAR_PORT: PORT,
      },
      shell: process.platform === "win32",
      // Own process group so SIGTERM reaches the node registrar child, not only pnpm.
      detached: process.platform !== "win32",
    },
  );

  let registrarLog = "";
  registrar.stdout.on("data", (d) => {
    registrarLog += d.toString();
    process.stdout.write(d);
  });
  registrar.stderr.on("data", (d) => {
    registrarLog += d.toString();
    process.stderr.write(d);
  });

  const ready = await waitForHealth();
  if (!ready) {
    console.error("FAIL: registrar did not become healthy");
    console.error(registrarLog.slice(-2000));
    killRegistrar(registrar);
    process.exit(1);
  }
  const mcpOk = await assertMcpResponds();
  if (!mcpOk) {
    console.error("FAIL: registrar /health ok but /mcp did not respond");
    console.error(registrarLog.slice(-2000));
    killRegistrar(registrar);
    process.exit(1);
  }
  console.log("OK: registrar healthy (/health + /mcp)");

  let failed = false;
  for (const suite of ["active", "draft"]) {
    console.log(`\n=== MCP server conformance suite: ${suite} ===`);
    const { code } = await run(process.execPath, [
      bin,
      "server",
      "--url",
      URL,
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

  killRegistrar(registrar);
  await sleep(300);

  if (failed) {
    console.error(
      "\nFAIL: one or more conformance suites failed (expected-failures is empty)",
    );
    process.exit(1);
  }
  console.log(
    "\nOK: active + draft server suites passed with zero expected failures",
  );
  console.log(`    active: 30 scenarios · draft: 19 scenarios · pin a989655`);
  process.exit(0);
}

function killRegistrar(registrar) {
  try {
    if (registrar.pid && process.platform !== "win32") {
      process.kill(-registrar.pid, "SIGTERM");
    } else {
      registrar.kill("SIGTERM");
    }
  } catch {
    try {
      registrar.kill("SIGTERM");
    } catch {
      // already exited
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
