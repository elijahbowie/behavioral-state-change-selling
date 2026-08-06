import { describe, expect, it } from "vitest";
import {
  ACTIVE_SERVER_SCENARIOS,
  DRAFT_SERVER_SCENARIO_COUNT,
  DRAFT_SERVER_SCENARIOS,
} from "../src/scenarios.js";

describe("pinned scenario inventory", () => {
  it("lists all 19 draft server scenarios", () => {
    expect(DRAFT_SERVER_SCENARIO_COUNT).toBe(19);
    expect(DRAFT_SERVER_SCENARIOS).toHaveLength(19);
    expect(new Set(DRAFT_SERVER_SCENARIOS).size).toBe(19);
  });

  it("includes header and request-state draft scenarios", () => {
    expect(DRAFT_SERVER_SCENARIOS).toContain(
      "http-custom-header-server-validation",
    );
    expect(DRAFT_SERVER_SCENARIOS).toContain(
      "input-required-result-request-state",
    );
    expect(DRAFT_SERVER_SCENARIOS).toContain(
      "input-required-result-tampered-state",
    );
  });

  it("keeps active suite free of draft-only names", () => {
    for (const draft of DRAFT_SERVER_SCENARIOS) {
      expect(ACTIVE_SERVER_SCENARIOS).not.toContain(draft);
    }
  });
});
