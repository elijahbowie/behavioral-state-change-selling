/**
 * Pinned draft server scenarios from conformance@a989655
 * (`listDraftClientScenarios()` — 19 scenarios introduced in 2026-07-28).
 *
 * Source of truth remains the official package at the pinned SHA; this list
 * is a local gate so CI fails if the installed runner drifts.
 */
export const DRAFT_SERVER_SCENARIOS = [
  "server-stateless",
  "sep-2164-resource-not-found",
  "caching",
  "http-header-validation",
  "http-custom-header-server-validation",
  "input-required-result-basic-elicitation",
  "input-required-result-basic-sampling",
  "input-required-result-basic-list-roots",
  "input-required-result-request-state",
  "input-required-result-multiple-input-requests",
  "input-required-result-multi-round",
  "input-required-result-missing-input-response",
  "input-required-result-non-tool-request",
  "input-required-result-result-type",
  "input-required-result-unsupported-methods",
  "input-required-result-tampered-state",
  "input-required-result-capability-check",
  "input-required-result-ignore-extra-params",
  "input-required-result-validate-input",
] as const;

export type DraftServerScenario = (typeof DRAFT_SERVER_SCENARIOS)[number];

export const DRAFT_SERVER_SCENARIO_COUNT = DRAFT_SERVER_SCENARIOS.length;

/**
 * Active suite excludes pending + draft-introduced scenarios.
 * Captured from the pinned runner for regression detection.
 */
export const ACTIVE_SERVER_SCENARIOS = [
  "server-initialize",
  "logging-set-level",
  "ping",
  "completion-complete",
  "tools-list",
  "tools-call-simple-text",
  "tools-call-image",
  "tools-call-audio",
  "tools-call-embedded-resource",
  "tools-call-mixed-content",
  "tools-call-with-logging",
  "tools-call-error",
  "tools-call-with-progress",
  "tools-call-sampling",
  "tools-call-elicitation",
  "elicitation-sep1034-defaults",
  "server-sse-multiple-streams",
  "elicitation-sep1330-enums",
  "resources-list",
  "resources-read-text",
  "resources-read-binary",
  "resources-templates-read",
  "resources-subscribe",
  "resources-unsubscribe",
  "prompts-list",
  "prompts-get-simple",
  "prompts-get-with-args",
  "prompts-get-embedded-resource",
  "prompts-get-with-image",
  "dns-rebinding-protection",
] as const;

export type ActiveServerScenario = (typeof ACTIVE_SERVER_SCENARIOS)[number];
