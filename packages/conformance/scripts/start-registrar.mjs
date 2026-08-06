#!/usr/bin/env node
/**
 * Start the test-only everything-style registrar (active + draft fixtures).
 *
 *   pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run registrar:start
 *   BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp pnpm conformance
 */

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const distEntry = join(pkgRoot, "dist", "registrar", "everything-server.js");
const srcEntry = join(pkgRoot, "src", "registrar", "everything-server.ts");

const entry = existsSync(distEntry) ? distEntry : srcEntry;
const args = existsSync(distEntry)
  ? [distEntry]
  : ["exec", "tsx", srcEntry];
const cmd = existsSync(distEntry) ? process.execPath : "pnpm";

const child = spawn(cmd, args, {
  cwd: pkgRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    BSCS_REGISTRAR_HOST: process.env.BSCS_REGISTRAR_HOST ?? "127.0.0.1",
    BSCS_REGISTRAR_PORT: process.env.BSCS_REGISTRAR_PORT ?? "3921",
  },
  shell: process.platform === "win32",
});

child.on("exit", (code, signal) => {
  process.exit(signal ? 1 : code ?? 1);
});
