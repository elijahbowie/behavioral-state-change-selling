import { describe, expect, it } from "vitest";
import { softImport } from "../src/soft-import.js";
import {
  registrarInfo,
  DRAFT_FIXTURE_TOOL_NAMES,
  PRODUCTION_TOOL_NAMES,
} from "../src/registrar/server.js";

describe("soft imports of sibling packages", () => {
  it("attempts @entrepreneurialimpactcollective/bscs-sdk entry when linked in the workspace", async () => {
    const result = await softImport("@entrepreneurialimpactcollective/bscs-sdk");
    if (result.ok) {
      expect(result.mod).toBeTypeOf("object");
    } else {
      // Conformance must not depend on production packages; soft-fail is expected.
      expect(result.reason).toMatch(
        /@entrepreneurialimpactcollective\/bscs-sdk/,
      );
    }
  });

  it("attempts @entrepreneurialimpactcollective/bscs-mcp entry when linked in the workspace", async () => {
    const result = await softImport("@entrepreneurialimpactcollective/bscs-mcp");
    if (result.ok) {
      expect(result.mod).toBeTypeOf("object");
    } else {
      expect(result.reason).toMatch(
        /@entrepreneurialimpactcollective\/bscs-mcp/,
      );
    }
  });

  it("attempts @entrepreneurialimpactcollective/bscs-worker entry when linked in the workspace", async () => {
    const result = await softImport(
      "@entrepreneurialimpactcollective/bscs-worker",
    );
    if (result.ok) {
      expect(result.mod).toBeTypeOf("object");
    } else {
      expect(result.reason).toMatch(
        /@entrepreneurialimpactcollective\/bscs-worker/,
      );
    }
  });
});

describe("test-only registrar", () => {
  it("hosts everything-style fixtures, not production bscs_* tools", () => {
    const info = registrarInfo();
    expect(info.kind).toBe("test-only");
    expect(info.status).toBe("ready");
    expect(info.draftScenarioCount).toBe(19);
    expect([...PRODUCTION_TOOL_NAMES]).toEqual([
      "bscs_diagnose",
      "bscs_design",
      "bscs_audit",
      "bscs_evaluate",
      "bscs_calculate",
      "bscs_reference",
    ]);
    expect(info.fixtureTools).toContain("test_input_required_result_elicitation");
    expect(info.fixtureTools).toContain("test_x_mcp_header");
    expect(DRAFT_FIXTURE_TOOL_NAMES.length).toBeGreaterThan(0);
    expect(info.note).toMatch(/everything-style|fixtures/i);
  });
});
