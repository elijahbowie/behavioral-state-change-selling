/**
 * Pins the official MCP conformance scenario set.
 *
 * Scenarios index:
 * https://github.com/modelcontextprotocol/conformance/blob/a9896553900a2ef61787b57adfcbbe936a8ab1f9/src/scenarios/index.ts
 *
 * npm `@modelcontextprotocol/conformance@0.2.0-alpha.10` publishes this exact gitHead.
 */

export const CONFORMANCE_GIT_SHA =
  "a9896553900a2ef61787b57adfcbbe936a8ab1f9" as const;

export const CONFORMANCE_SCENARIOS_URL =
  `https://github.com/modelcontextprotocol/conformance/blob/${CONFORMANCE_GIT_SHA}/src/scenarios/index.ts` as const;

export const CONFORMANCE_NPM_PACKAGE =
  "@modelcontextprotocol/conformance" as const;

export const CONFORMANCE_NPM_VERSION = "0.2.0-alpha.10" as const;

/** Draft protocol wire version used by `--suite draft` / `--spec-version draft`. */
export const DRAFT_PROTOCOL_VERSION = "2026-07-28" as const;

/** Authorization scenarios run via `conformance authorization` (not `server`). */
export const AUTHORIZATION_SCENARIOS = [
  "authorization-server-metadata-endpoint",
  "authorization-code-grant",
] as const;

export type AuthorizationScenario = (typeof AUTHORIZATION_SCENARIOS)[number];
