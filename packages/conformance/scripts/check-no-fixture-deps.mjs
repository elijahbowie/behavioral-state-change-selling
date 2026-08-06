#!/usr/bin/env node
/**
 * Fail if production packages depend on conformance fixtures.
 */

import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const repoRoot = join(pkgRoot, "..", "..");

async function loadFinder() {
  const dist = join(pkgRoot, "dist", "checks", "no-fixture-deps.js");
  if (existsSync(dist)) {
    return (await import(pathToFileURL(dist).href)).findFixtureLeaks;
  }
  // Fallback: inline minimal scan via dynamic tsx-less parse of package.json only
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  return (root) => {
    const leaks = [];
    const packagesRoot = join(root, "packages");
    if (!existsSync(packagesRoot)) return leaks;
    const markers = [
      "@entrepreneurialimpactcollective/bscs-conformance",
      "packages/conformance",
      "conformance/fixtures",
      "conformance/registrar",
      "test-only-registrar",
      "everything-server",
    ];
    for (const entry of readdirSync(packagesRoot)) {
      const dir = join(packagesRoot, entry);
      if (!statSync(dir).isDirectory() || entry === "conformance") continue;
      const pkgPath = join(dir, "package.json");
      if (!existsSync(pkgPath)) continue;
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
      const deps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.optionalDependencies ?? {}),
        ...(pkg.peerDependencies ?? {}),
      };
      for (const dep of Object.keys(deps)) {
        for (const marker of markers) {
          if (dep === marker || dep.includes(marker)) {
            leaks.push({
              packageName: pkg.name ?? entry,
              file: `packages/${entry}/package.json`,
              marker,
              line: 1,
              text: `dependency ${dep}`,
            });
          }
        }
      }
    }
    return leaks;
  };
}

async function main() {
  const findFixtureLeaks = await loadFinder();
  const leaks = findFixtureLeaks(repoRoot);
  if (leaks.length === 0) {
    console.log("OK: no production → fixture/conformance dependency edges found.");
    process.exit(0);
  }
  console.error("FAIL: production packages reference conformance fixtures:");
  for (const leak of leaks) {
    console.error(
      `  - ${leak.packageName} ${leak.file}:${leak.line} [${leak.marker}] ${leak.text}`,
    );
  }
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
