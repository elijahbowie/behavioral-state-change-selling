import type { CallToolResult } from "@modelcontextprotocol/server";

import type { BscsSdkClient, SdkOperation, SdkWireResult } from "./sdk-client.js";

export type AdapterLog = {
  level: "error" | "info";
  event: string;
  correlationId: string;
  tool: string;
  /** Never include raw SDK exception messages or stacks in production logs. */
  faultClass?: "sdk_rejection";
};

export type AdapterLogger = (entry: AdapterLog) => void;

const defaultLogger: AdapterLogger = (entry) => {
  // Structured, redacted — no exception text.
  console.error(JSON.stringify(entry));
};

function isSdkWireResult(value: unknown): value is SdkWireResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    typeof (value as { ok: unknown }).ok === "boolean" &&
    "warnings" in value &&
    "meta" in value
  );
}

function internalErrorResult(correlationId: string): SdkWireResult {
  return {
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "Internal error",
      correlationId,
    },
    warnings: [],
    meta: {},
  };
}

function toToolResult(payload: SdkWireResult, isError: boolean): CallToolResult {
  const text = JSON.stringify(payload);
  return {
    content: [{ type: "text", text }],
    structuredContent: payload as Record<string, unknown>,
    ...(isError ? { isError: true } : {}),
  };
}

export type InvokeOptions = {
  sdk: BscsSdkClient;
  operation: SdkOperation;
  args: unknown;
  correlationId?: string;
  logger?: AdapterLogger;
  now?: () => string;
};

/**
 * 1:1 SDK delegate. Catches rejected SDK faults only — expected `ok:false`
 * results become MCP `isError:true` without swallowing.
 */
export async function invokeSdkTool(options: InvokeOptions): Promise<CallToolResult> {
  const correlationId = options.correlationId ?? crypto.randomUUID();
  const logger = options.logger ?? defaultLogger;
  const tool = `bscs_${options.operation}`;

  try {
    const raw = await Promise.resolve(options.sdk[options.operation](options.args));
    if (!isSdkWireResult(raw)) {
      logger({
        level: "error",
        event: "sdk_invalid_shape",
        correlationId,
        tool,
        faultClass: "sdk_rejection",
      });
      return toToolResult(internalErrorResult(correlationId), true);
    }
    return toToolResult(raw, raw.ok === false);
  } catch {
    logger({
      level: "error",
      event: "sdk_fault",
      correlationId,
      tool,
      faultClass: "sdk_rejection",
    });
    return toToolResult(internalErrorResult(correlationId), true);
  }
}
