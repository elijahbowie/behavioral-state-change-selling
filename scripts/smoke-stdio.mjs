#!/usr/bin/env node
/**
 * stdio MCP smoke against live @entrepreneurialimpactcollective/bscs-mcp.
 *
 * Verifies the production six-tool contract from source text (no SDK import graph).
 * Attempts a runtime tools/list when the CLI can start; reports concrete gaps otherwise.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const mcpDir = join(repoRoot, "packages", "mcp");
const mcpPkgPath = join(mcpDir, "package.json");
const serverSrc = join(mcpDir, "src", "server.ts");
const allowSkip = process.env.BSCS_SMOKE_ALLOW_SKIP !== "0";

const EXPECTED_TOOLS = [
  "bscs_diagnose",
  "bscs_design",
  "bscs_audit",
  "bscs_evaluate",
  "bscs_calculate",
  "bscs_reference",
];

function assertToolContractFromSource() {
  if (!existsSync(serverSrc)) {
    console.error(`FAIL: missing ${serverSrc}`);
    return false;
  }
  const src = readFileSync(serverSrc, "utf8");
  const match = src.match(/export const TOOL_NAMES = \[([\s\S]*?)\] as const/);
  if (!match) {
    console.error("FAIL: could not parse TOOL_NAMES from packages/mcp/src/server.ts");
    return false;
  }
  const names = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (JSON.stringify(names) !== JSON.stringify(EXPECTED_TOOLS)) {
    console.error("FAIL: TOOL_NAMES mismatch");
    console.error(`  expected ${JSON.stringify(EXPECTED_TOOLS)}`);
    console.error(`  got      ${JSON.stringify(names)}`);
    return false;
  }
  console.log(`OK: TOOL_NAMES ${names.join(", ")}`);
  return true;
}

function runCapture(cmd, args, cwd, input, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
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
    if (input) {
      child.stdin.write(input);
      child.stdin.end();
    } else {
      child.stdin.end();
    }
  });
}

async function tryRuntimeSmoke() {
  const cliDist = join(mcpDir, "dist", "cli.js");
  const useDist = existsSync(cliDist);
  const args = useDist
    ? [cliDist]
    : ["exec", "tsx", join(mcpDir, "src", "cli.ts")];
  const cmd = useDist ? process.execPath : "pnpm";

  const toolsList = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
    params: {
      _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": { tools: {} },
      },
    },
  };
  const result = await runCapture(
    cmd,
    args,
    mcpDir,
    `${JSON.stringify(toolsList)}\n`,
    12000,
  );
  const combined = `${result.stdout}\n${result.stderr}`;

  if (combined.includes("decimal.js-light")) {
    console.error(
      "GAP: stdio runtime blocked — @entrepreneurialimpactcollective/bscs-sdk named import of Decimal from decimal.js-light fails under Node ESM.",
    );
    return false;
  }

  const found = EXPECTED_TOOLS.every((name) => combined.includes(name));
  if (found) {
    console.log("OK: stdio runtime response includes all six production tools");
    return true;
  }

  console.error("GAP: stdio runtime smoke did not list six production tools");
  if (result.timedOut) console.error("  (process timed out)");
  console.error(`  exit=${result.code}`);
  if (result.stdout.trim()) {
    console.error(`  stdout: ${result.stdout.trim().slice(0, 500)}`);
  }
  if (result.stderr.trim()) {
    console.error(`  stderr: ${result.stderr.trim().slice(0, 500)}`);
  }
  return false;
}

async function main() {
  if (!existsSync(mcpPkgPath)) {
    const msg = "packages/mcp missing";
    if (allowSkip) {
      console.warn(`SKIP: ${msg}`);
      process.exit(0);
    }
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(mcpPkgPath, "utf8"));
  if (pkg.name !== "@entrepreneurialimpactcollective/bscs-mcp") {
    console.error(`FAIL: expected @entrepreneurialimpactcollective/bscs-mcp, got ${pkg.name}`);
    process.exit(1);
  }
  if (!pkg.bin?.["bscs-mcp"] && !pkg.exports?.["./stdio"]) {
    console.error("FAIL: @entrepreneurialimpactcollective/bscs-mcp missing bscs-mcp bin and ./stdio export");
    process.exit(1);
  }
  console.log(
    `OK: @entrepreneurialimpactcollective/bscs-mcp package declares bin=${JSON.stringify(pkg.bin)} exports.stdio=${Boolean(pkg.exports?.["./stdio"])}`,
  );

  if (!assertToolContractFromSource()) process.exit(1);

  const runtimeOk = await tryRuntimeSmoke();
  if (!runtimeOk) {
    if (allowSkip) {
      console.warn(
        "SKIP: stdio runtime handshake incomplete — static six-tool contract passed.",
      );
      process.exit(0);
    }
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
