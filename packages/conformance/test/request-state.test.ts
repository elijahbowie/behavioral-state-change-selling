import { describe, expect, it } from "vitest";
import {
  createDemoRequestStateCodec,
  mintDemoState,
  tamperState,
} from "../src/checks/request-state.js";

describe("official requestState codec", () => {
  it("mints integrity-protected requestState wire values", async () => {
    const codec = createDemoRequestStateCodec();
    const state = await mintDemoState(codec, {
      round: 1,
      tool: "test_input_required_result_request_state",
    });
    expect(state.startsWith("v1.")).toBe(true);
    expect(state.split(".").length).toBeGreaterThanOrEqual(3);
  });

  it("produces a distinct tampered token for negative checks", async () => {
    const codec = createDemoRequestStateCodec();
    const state = await mintDemoState(codec, {
      round: 1,
      tool: "test_input_required_result_tampered_state",
    });
    const bad = tamperState(state);
    expect(bad).not.toBe(state);
    expect(bad.endsWith("-TAMPERED")).toBe(true);
  });
});
