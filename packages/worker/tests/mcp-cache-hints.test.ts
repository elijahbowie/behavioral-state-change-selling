import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import type { BscsSdkClient, SdkWireResult } from "@entrepreneurialimpactcollective/bscs-mcp";
import {
  CLIENT_CAPABILITIES_META_KEY,
  MCP_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
} from "@entrepreneurialimpactcollective/bscs-mcp";

import type { WorkerEnv } from "../src/env.js";
import { handleMcpApi, setMcpSdkForTests } from "../src/mcp-api.js";

function ok(data: unknown): SdkWireResult {
  return { ok: true, data, warnings: [], meta: { v: 1 } };
}

function mockSdk(): BscsSdkClient {
  return {
    diagnose: async () => ok({ candidates: [] }),
    design: async () => ok({ status: "pass" }),
    audit: async () => ok({ status: "pass" }),
    evaluate: async () => ok({ successful: null }),
    calculate: async () => ok({ value: "1" }),
    reference: async () => ok({ entries: [] }),
  };
}

function modernBody(method: string, name?: string): unknown {
  return {
    jsonrpc: "2.0",
    id: 1,
    method,
    params: {
      ...(name ? { name, arguments: {} } : {}),
      _meta: {
        [PROTOCOL_VERSION_META_KEY]: MCP_PROTOCOL_VERSION,
        [CLIENT_CAPABILITIES_META_KEY]: { tools: {} },
      },
    },
  };
}

function modernPost(method: string): Request {
  return new Request("https://mcp.example.com/mcp", {
    method: "POST",
    headers: {
      host: "mcp.example.com",
      "content-type": "application/json",
      "mcp-protocol-version": MCP_PROTOCOL_VERSION,
      "mcp-method": method,
    },
    body: JSON.stringify(modernBody(method)),
  });
}

function env(): WorkerEnv {
  return {
    OAUTH_KV: {} as KVNamespace,
    SECURITY_STATE: {} as DurableObjectNamespace,
    DCR_HMAC_SECRET: "unit-test-secret-value",
    CF_ACCESS_TEAM_DOMAIN: "team.example.com",
    CF_ACCESS_AUD: "aud",
    PUBLIC_ORIGIN: "https://mcp.example.com",
    MCP_RESOURCE: "https://mcp.example.com/mcp",
    ALLOWED_HOSTS: "mcp.example.com",
    ALLOWED_ORIGINS: "https://mcp.example.com",
    OAUTH_PROVIDER: {} as WorkerEnv["OAUTH_PROVIDER"],
  };
}

function executionCtx(): ExecutionContext {
  return {
    waitUntil() {},
    passThroughOnException() {},
    props: {},
  } as ExecutionContext;
}

describe("Worker MCP cacheHints", () => {
  afterEach(() => {
    setMcpSdkForTests(null);
  });

  it("handleMcpApi returns ttlMs/cacheScope on tools/list and server/discover", async () => {
    setMcpSdkForTests(mockSdk());
    const workerEnv = env();
    const ctx = executionCtx();

    for (const method of ["tools/list", "server/discover"] as const) {
      const response = await handleMcpApi(modernPost(method), workerEnv, ctx);
      assert.equal(response.status, 200, method);
      const json = (await response.json()) as {
        result?: { ttlMs?: number; cacheScope?: string };
        error?: unknown;
      };
      assert.equal(json.error, undefined, `${method} error: ${JSON.stringify(json.error)}`);
      assert.equal(json.result?.ttlMs, 3_600_000, method);
      assert.equal(json.result?.cacheScope, "public", method);
    }
  });
});
