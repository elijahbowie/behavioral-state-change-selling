import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  FIXTURE_MODULE_MARKERS,
  PRODUCTION_PACKAGE_NAMES,
} from "../soft-import.js";

export interface FixtureLeak {
  packageName: string;
  file: string;
  marker: string;
  line: number;
  text: string;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === ".git") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else if (/\.(json|ts|tsx|js|mjs|cjs|md)$/.test(name)) out.push(full);
  }
  return out;
}

function readPackageName(pkgDir: string): string | undefined {
  const pkgPath = join(pkgDir, "package.json");
  if (!existsSync(pkgPath)) return undefined;
  try {
    const raw = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      name?: string;
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    return raw.name;
  } catch {
    return undefined;
  }
}

function productionDeps(pkgDir: string): string[] {
  const pkgPath = join(pkgDir, "package.json");
  const raw = JSON.parse(readFileSync(pkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
  };
  return [
    ...Object.keys(raw.dependencies ?? {}),
    ...Object.keys(raw.optionalDependencies ?? {}),
    ...Object.keys(raw.peerDependencies ?? {}),
  ];
}

/**
 * Scan production packages for fixture / conformance module edges.
 * `@entrepreneurialimpactcollective/bscs-conformance` itself is excluded (it is the fixture host).
 */
export function findFixtureLeaks(repoRoot: string): FixtureLeak[] {
  const packagesRoot = join(repoRoot, "packages");
  const leaks: FixtureLeak[] = [];

  if (!existsSync(packagesRoot)) return leaks;

  for (const entry of readdirSync(packagesRoot)) {
    const pkgDir = join(packagesRoot, entry);
    if (!statSync(pkgDir).isDirectory()) continue;
    const name = readPackageName(pkgDir);
    if (!name || name === "@entrepreneurialimpactcollective/bscs-conformance") continue;
    if (
      !(PRODUCTION_PACKAGE_NAMES as readonly string[]).includes(name) &&
      !name.startsWith("@entrepreneurialimpactcollective/bscs-")
    ) {
      continue;
    }

    // package.json dependency edges
    for (const dep of productionDeps(pkgDir)) {
      for (const marker of FIXTURE_MODULE_MARKERS) {
        if (dep === marker || dep.includes(marker)) {
          leaks.push({
            packageName: name,
            file: relative(repoRoot, join(pkgDir, "package.json")),
            marker,
            line: 1,
            text: `dependency ${dep}`,
          });
        }
      }
    }

    // source imports (exclude test/ folders inside production packages)
    for (const file of walkFiles(pkgDir)) {
      const rel = relative(repoRoot, file);
      if (rel.includes(`${entry}/test/`) || rel.includes(`${entry}/tests/`)) {
        continue;
      }
      if (rel.includes("/fixtures/") && entry !== "compiler") {
        // compiler may keep local parse fixtures; flag only conformance markers
      }
      const text = readFileSync(file, "utf8");
      const lines = text.split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const marker of FIXTURE_MODULE_MARKERS) {
          if (line.includes(marker)) {
            leaks.push({
              packageName: name,
              file: rel,
              marker,
              line: idx + 1,
              text: line.trim(),
            });
          }
        }
      });
    }
  }

  return leaks;
}
