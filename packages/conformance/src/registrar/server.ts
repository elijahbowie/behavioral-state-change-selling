/**
 * Test-only MCP registrar entry — everything-style fixtures for official
 * active + draft conformance suites.
 *
 * Fixture tools/resources/prompts live ONLY in this package
 * (`everything-server.ts`). Production `@entrepreneurialimpactcollective/bscs-mcp` / `@entrepreneurialimpactcollective/bscs-worker` must never
 * import this module.
 */

import { CONFORMANCE_GIT_SHA, DRAFT_PROTOCOL_VERSION } from "../pin.js";
import { DRAFT_SERVER_SCENARIOS } from "../scenarios.js";
import {
  startEverythingRegistrar,
  type StartEverythingRegistrarOptions,
} from "./everything-server.js";

export const REGISTRAR_DEFAULT_HOST = "127.0.0.1";
export const REGISTRAR_DEFAULT_PORT = 3921;

/** Production BSCS tools — never registered here (see @entrepreneurialimpactcollective/bscs-mcp). */
export const PRODUCTION_TOOL_NAMES = [
  "bscs_diagnose",
  "bscs_design",
  "bscs_audit",
  "bscs_evaluate",
  "bscs_calculate",
  "bscs_reference",
] as const;

/**
 * Draft InputRequiredResult / SEP-2322 fixture tool names registered by the
 * everything-server (names match official scenario requirements).
 */
export const DRAFT_FIXTURE_TOOL_NAMES = [
  "test_input_required_result_elicitation",
  "test_input_required_result_sampling",
  "test_input_required_result_list_roots",
  "test_input_required_result_request_state",
  "test_input_required_result_multiple_inputs",
  "test_input_required_result_multi_round",
  "test_input_required_result_tampered_state",
  "test_input_required_result_capabilities",
  "test_x_mcp_header",
  "test_missing_capability",
  "test_streaming_elicitation",
  "test_logging_tool",
  "test_trigger_tool_change",
  "test_trigger_prompt_change",
] as const;

export interface RegistrarInfo {
  kind: "test-only";
  mcpPath: "/mcp";
  protocolVersion: typeof DRAFT_PROTOCOL_VERSION;
  conformanceGitSha: typeof CONFORMANCE_GIT_SHA;
  draftScenarioCount: number;
  draftScenarios: readonly string[];
  productionTools: readonly string[];
  fixtureTools: readonly string[];
  status: "ready";
  note: string;
}

export function registrarInfo(): RegistrarInfo {
  return {
    kind: "test-only",
    mcpPath: "/mcp",
    protocolVersion: DRAFT_PROTOCOL_VERSION,
    conformanceGitSha: CONFORMANCE_GIT_SHA,
    draftScenarioCount: DRAFT_SERVER_SCENARIOS.length,
    draftScenarios: DRAFT_SERVER_SCENARIOS,
    productionTools: PRODUCTION_TOOL_NAMES,
    fixtureTools: DRAFT_FIXTURE_TOOL_NAMES,
    status: "ready",
    note:
      "Test-only everything-style Streamable HTTP registrar (dual-era active+draft fixtures). Set BSCS_CONFORMANCE_URL to /mcp. Does not register production bscs_* tools. Do not import from @entrepreneurialimpactcollective/bscs-mcp or @entrepreneurialimpactcollective/bscs-worker.",
  };
}

export type StartRegistrarOptions = StartEverythingRegistrarOptions;

export async function startRegistrar(options: StartRegistrarOptions = {}) {
  return startEverythingRegistrar({
    host: options.host ?? REGISTRAR_DEFAULT_HOST,
    port: options.port ?? REGISTRAR_DEFAULT_PORT,
  });
}
