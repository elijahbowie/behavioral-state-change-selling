#!/usr/bin/env node
/**
 * Pack @entrepreneurialimpactcollective/bscs-sdk and prove the published entry imports from the tarball.
 * Requires a successful package build. Soft-skip is only for a missing package tree.
 */

import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const sdkDir = join(repoRoot, "packages", "sdk");
const sdkPkg = join(sdkDir, "package.json");
const allowSkip = process.env.BSCS_SMOKE_ALLOW_SKIP !== "0";

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("exit", (code, signal) => resolve(signal ? 1 : code ?? 1));
  });
}

async function main() {
  if (!existsSync(sdkPkg)) {
    const msg = "packages/sdk/package.json missing";
    if (allowSkip) {
      console.warn(`SKIP: ${msg}`);
      process.exit(0);
    }
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(sdkPkg, "utf8"));
  if (pkg.name !== "@entrepreneurialimpactcollective/bscs-sdk") {
    console.error(`FAIL: expected package name @entrepreneurialimpactcollective/bscs-sdk, got ${pkg.name}`);
    process.exit(1);
  }

  const buildCode = await run("pnpm", ["--filter", "@entrepreneurialimpactcollective/bscs-sdk", "build"], repoRoot);
  if (buildCode !== 0) {
    console.error("FAIL: @entrepreneurialimpactcollective/bscs-sdk build failed — cannot pack-smoke");
    process.exit(buildCode);
  }

  const dir = mkdtempSync(join(tmpdir(), "bscs-pack-smoke-"));
  try {
    const packCode = await run("pnpm", ["pack", "--pack-destination", dir], sdkDir);
    if (packCode !== 0) {
      console.error("FAIL: pnpm pack failed for @entrepreneurialimpactcollective/bscs-sdk");
      process.exit(packCode);
    }

    const tarballs = readdirSync(dir).filter((f) => f.endsWith(".tgz"));
    if (tarballs.length !== 1) {
      console.error(`FAIL: expected one tarball, found ${tarballs.length}`);
      process.exit(1);
    }
    const tarball = join(dir, tarballs[0]);
    console.log(`OK: packed ${pkg.name} → ${tarball}`);

    const extractDir = join(dir, "extract");
    mkdirSync(extractDir, { recursive: true });
    execFileSync("tar", ["-xzf", tarball, "-C", extractDir]);
    const unpacked = join(extractDir, "package");
    if (!existsSync(join(unpacked, "package.json"))) {
      console.error("FAIL: tarball missing package/package.json");
      process.exit(1);
    }
    if (!existsSync(join(unpacked, "dist", "index.js"))) {
      console.error("FAIL: tarball missing dist/index.js (files field / build output)");
      process.exit(1);
    }
    if (!existsSync(join(unpacked, "src", "generated", "manifest.json"))) {
      console.error("FAIL: tarball missing src/generated/manifest.json");
      process.exit(1);
    }
    console.log("OK: tarball contains dist/index.js and generated manifest");

    // Install production deps into the unpacked package so the entry can resolve.
    const unpackPkg = JSON.parse(readFileSync(join(unpacked, "package.json"), "utf8"));
    writeFileSync(
      join(unpacked, "package.json"),
      JSON.stringify(
        {
          ...unpackPkg,
          private: true,
        },
        null,
        2,
      ),
    );
    const installCode = await run(
      "pnpm",
      ["install", "--prod", "--ignore-workspace"],
      unpacked,
    );
    if (installCode !== 0) {
      console.error("FAIL: could not install production deps into packed SDK");
      process.exit(installCode);
    }

    const entry = pathToFileURL(join(unpacked, "dist", "index.js")).href;
    try {
      const mod = await import(entry);
      const required = [
        "createSdk",
        "loadManifest",
        "diagnose",
        "design",
        "audit",
        "evaluate",
        "calculate",
        "reference",
        "OPERATIONAL_SPINE_ROWS",
        "ACTION_LADDER_STEPS",
      ];
      const missing = required.filter((k) => !(k in mod));
      if (missing.length > 0) {
        console.error(`FAIL: packed SDK missing exports: ${missing.join(", ")}`);
        process.exit(1);
      }
      if (
        !Array.isArray(mod.OPERATIONAL_SPINE_ROWS) ||
        mod.OPERATIONAL_SPINE_ROWS.length !== 12
      ) {
        console.error("FAIL: OPERATIONAL_SPINE_ROWS length !== 12");
        process.exit(1);
      }
      if (
        !Array.isArray(mod.ACTION_LADDER_STEPS) ||
        mod.ACTION_LADDER_STEPS.length !== 10
      ) {
        console.error("FAIL: ACTION_LADDER_STEPS length !== 10");
        process.exit(1);
      }
      const manifest = await mod.loadManifest();
      const sdk = mod.createSdk(manifest);
      const result = await sdk.diagnose({
        answers: [{ id: "Q1", answer: "unknown" }],
      });
      if (!result || typeof result.ok !== "boolean") {
        console.error("FAIL: createSdk().diagnose did not return a Result");
        process.exit(1);
      }
      console.log("OK: packed @entrepreneurialimpactcollective/bscs-sdk imports and createSdk().diagnose runs");
      process.exit(0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("FAIL: packed @entrepreneurialimpactcollective/bscs-sdk entry import/runtime failed");
      console.error(`  ${message}`);
      if (message.includes("decimal.js-light")) {
        console.error(
          "GAP: @entrepreneurialimpactcollective/bscs-sdk imports { Decimal } from decimal.js-light, but the package only provides a default export under Node ESM.",
        );
      }
      process.exit(1);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
