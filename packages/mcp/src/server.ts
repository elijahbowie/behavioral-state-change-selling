import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { invokeSdkTool, type AdapterLogger } from "./adapters.js";
import { BSCS_MCP_VERSION } from "./constants.js";
import type { BscsSdkClient, SdkOperation } from "./sdk-client.js";
import { SDK_OPERATIONS } from "./sdk-client.js";

export const TOOL_NAMES = [
  "bscs_diagnose",
  "bscs_design",
  "bscs_audit",
  "bscs_evaluate",
  "bscs_calculate",
  "bscs_reference",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

const TOOL_META: Record<
  ToolName,
  { operation: SdkOperation; title: string; description: string }
> = {
  bscs_diagnose: {
    operation: "diagnose",
    title: "BSCS Diagnose",
    description: "Map Q1–Q9 diagnostic answers to coexisting barrier-state candidates.",
  },
  bscs_design: {
    operation: "design",
    title: "BSCS Design",
    description: "Normalize one artifact draft and return status, readiness, and findings.",
  },
  bscs_audit: {
    operation: "audit",
    title: "BSCS Audit",
    description: "Cross-bundle audit of 1–50 artifact drafts.",
  },
  bscs_evaluate: {
    operation: "evaluate",
    title: "BSCS Evaluate",
    description: "Assess a closed commercial transition with evidence and guardrails.",
  },
  bscs_calculate: {
    operation: "calculate",
    title: "BSCS Calculate",
    description: "Compute status-quo-burden or net-decision-value with canonical decimals.",
  },
  bscs_reference: {
    operation: "reference",
    title: "BSCS Reference",
    description: "Exact methodology get or deterministic ranked search.",
  },
};

/** Loose object args — SDK owns validation. */
const toolArgsSchema = z.object({}).passthrough();

export type CreateBscsMcpServerOptions = {
  sdk: BscsSdkClient;
  name?: string;
  version?: string;
  logger?: AdapterLogger;
};

/**
 * Build a production MCP server: six tools only.
 * No resources, prompts, sampling, elicitation, or conformance tools.
 */
export function createBscsMcpServer(options: CreateBscsMcpServerOptions): McpServer {
  const server = new McpServer(
    {
      name: options.name ?? "bscs",
      version: options.version ?? BSCS_MCP_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
      cacheHints: {
        "tools/list": { ttlMs: 3_600_000, cacheScope: "public" },
        "server/discover": { ttlMs: 3_600_000, cacheScope: "public" },
      },
    },
  );

  for (const toolName of TOOL_NAMES) {
    const meta = TOOL_META[toolName];
    server.registerTool(
      toolName,
      {
        title: meta.title,
        description: meta.description,
        inputSchema: toolArgsSchema,
      },
      async (args: Record<string, unknown>) =>
        invokeSdkTool({
          sdk: options.sdk,
          operation: meta.operation,
          args,
          ...(options.logger ? { logger: options.logger } : {}),
        }),
    );
  }

  // Sanity: registered set must match the six SDK operations exactly.
  if (TOOL_NAMES.length !== SDK_OPERATIONS.length) {
    throw new Error("Tool/operation cardinality mismatch");
  }

  return server;
}

export function createBscsMcpServerFactory(
  options: CreateBscsMcpServerOptions,
): () => McpServer {
  return () => createBscsMcpServer(options);
}
