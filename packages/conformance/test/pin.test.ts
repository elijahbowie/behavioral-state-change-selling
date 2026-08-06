import { describe, expect, it } from "vitest";
import {
  AUTHORIZATION_SCENARIOS,
  CONFORMANCE_GIT_SHA,
  CONFORMANCE_NPM_VERSION,
  CONFORMANCE_SCENARIOS_URL,
  DRAFT_PROTOCOL_VERSION,
} from "../src/pin.js";

describe("conformance pin", () => {
  it("pins the published alpha that matches scenarios SHA a989655", () => {
    expect(CONFORMANCE_NPM_VERSION).toBe("0.2.0-alpha.10");
    expect(CONFORMANCE_GIT_SHA).toBe(
      "a9896553900a2ef61787b57adfcbbe936a8ab1f9",
    );
    expect(CONFORMANCE_SCENARIOS_URL).toContain(CONFORMANCE_GIT_SHA);
    expect(CONFORMANCE_SCENARIOS_URL).toContain("src/scenarios/index.ts");
  });

  it("targets draft protocol 2026-07-28", () => {
    expect(DRAFT_PROTOCOL_VERSION).toBe("2026-07-28");
  });

  it("runs exactly two authorization scenarios separately", () => {
    expect(AUTHORIZATION_SCENARIOS).toEqual([
      "authorization-server-metadata-endpoint",
      "authorization-code-grant",
    ]);
  });
});
