/**
 * Load real `@entrepreneurialimpactcollective/bscs-sdk` for MCP adapters — no stubs.
 */

import { createSdk, loadManifest, type BscsSdk } from "@entrepreneurialimpactcollective/bscs-sdk";

export type SdkErrorCode =
  | "INVALID_INPUT"
  | "UNKNOWN_REFERENCE"
  | "INVALID_CURSOR"
  | "UNSUPPORTED_CALCULATION"
  | "INTERNAL_ERROR"
  | (string & {});

/** Adapter wire shape (SDK Result JSON + optional correlationId on synthesized faults). */
export type SdkWireResult = {
  ok: boolean;
  data?: unknown;
  error?: {
    code: SdkErrorCode;
    message: string;
    issues?: unknown[];
    correlationId?: string;
  };
  warnings: unknown[];
  meta: unknown;
};

export type MaybePromise<T> = T | Promise<T>;

/**
 * Injectable client used by adapters.
 * Production: `createSdk(loadManifest())`.
 * Tests: mocks with the same six operations.
 */
export type BscsSdkClient = {
  diagnose(input: unknown): MaybePromise<SdkWireResult>;
  design(input: unknown): MaybePromise<SdkWireResult>;
  audit(input: unknown): MaybePromise<SdkWireResult>;
  evaluate(input: unknown): MaybePromise<SdkWireResult>;
  calculate(input: unknown): MaybePromise<SdkWireResult>;
  reference(input: unknown): MaybePromise<SdkWireResult>;
};

export type SdkOperation = keyof BscsSdkClient;

export const SDK_OPERATIONS = [
  "diagnose",
  "design",
  "audit",
  "evaluate",
  "calculate",
  "reference",
] as const satisfies readonly SdkOperation[];

function asClient(sdk: BscsSdk): BscsSdkClient {
  return {
    diagnose: (input) =>
      sdk.diagnose(input as Parameters<BscsSdk["diagnose"]>[0]) as MaybePromise<SdkWireResult>,
    design: (input) =>
      sdk.design(input as Parameters<BscsSdk["design"]>[0]) as MaybePromise<SdkWireResult>,
    audit: (input) =>
      sdk.audit(input as Parameters<BscsSdk["audit"]>[0]) as MaybePromise<SdkWireResult>,
    evaluate: (input) =>
      sdk.evaluate(input as Parameters<BscsSdk["evaluate"]>[0]) as MaybePromise<SdkWireResult>,
    calculate: (input) =>
      sdk.calculate(input as Parameters<BscsSdk["calculate"]>[0]) as MaybePromise<SdkWireResult>,
    reference: (input) =>
      sdk.reference(input as Parameters<BscsSdk["reference"]>[0]) as MaybePromise<SdkWireResult>,
  };
}

/** Bind the compiler-generated manifest via `createSdk(loadManifest())`. */
export function loadBscsSdkClient(): BscsSdkClient {
  return asClient(createSdk(loadManifest()));
}
