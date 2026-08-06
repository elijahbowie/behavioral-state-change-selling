#!/usr/bin/env node
/**
 * Verify installed @modelcontextprotocol/conformance matches the pinned SHA/version.
 */

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const require = createRequire(join(pkgRoot, "package.json"));

const EXPECTED_VERSION = "0.2.0-alpha.10";
const EXPECTED_SHA = "a9896553900a2ef61787b57adfcbbe936a8ab1f9";

function main() {
  let pkgPath;
  try {
    pkgPath = require.resolve("@modelcontextprotocol/conformance/package.json");
  } catch {
    console.error("FAIL: @modelcontextprotocol/conformance is not installed.");
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  if (pkg.version !== EXPECTED_VERSION) {
    console.error(
      `FAIL: expected conformance ${EXPECTED_VERSION}, got ${pkg.version}`,
    );
    process.exit(1);
  }

  // npm may embed gitHead; if present, assert it.
  if (pkg.gitHead && pkg.gitHead !== EXPECTED_SHA) {
    console.error(
      `FAIL: expected gitHead ${EXPECTED_SHA}, got ${pkg.gitHead}`,
    );
    process.exit(1);
  }

  console.log(
    `OK: ${pkg.name}@${pkg.version} pinned to scenarios SHA ${EXPECTED_SHA}`,
  );
  console.log(
    `    https://github.com/modelcontextprotocol/conformance/blob/${EXPECTED_SHA}/src/scenarios/index.ts`,
  );
}

main();
