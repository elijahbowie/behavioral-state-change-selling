import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findFixtureLeaks } from "../src/checks/no-fixture-deps.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("production dependency graph", () => {
  it("contains no fixture / conformance module edges", () => {
    const leaks = findFixtureLeaks(repoRoot);
    expect(leaks).toEqual([]);
  });
});
