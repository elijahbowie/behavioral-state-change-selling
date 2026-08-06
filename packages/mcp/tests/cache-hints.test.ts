import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  BSCS_MCP_VERSION,
  CLIENT_CAPABILITIES_META_KEY,
  MCP_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
  createBscsMcpServer,
  createBscsRemoteHandler,
  type BscsSdkClient,
  type SdkWireResult,
} from "../src/index.js";

const EXPECTED_CACHE_HINTS = {
  "tools/list": { ttlMs: 3_600_000, cacheScope: "public" },
  "server/discover": { ttlMs: 3_600_000, cacheScope: "public" },
} as const;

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
  const headers: Record<string, string> = {
    host: "mcp.example.com",
    "content-type": "application/json",
    "mcp-protocol-version": MCP_PROTOCOL_VERSION,
    "mcp-method": method,
  };
  return new Request("https://mcp.example.com/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(modernBody(method)),
  });
}

type ServerInternals = {
  _cacheHints?: typeof EXPECTED_CACHE_HINTS;
  _serverInfo: { name: string; version: string };
};

describe("BSCS_MCP_VERSION", () => {
  it("matches packages/mcp/package.json version", () => {
    const pkgPath = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
    assert.equal(BSCS_MCP_VERSION, pkg.version);
  });
});

describe("createBscsMcpServer cacheHints", () => {
  it("constructs with exact public catalog cacheHints and BSCS_MCP_VERSION", () => {
    const mcp = createBscsMcpServer({ sdk: mockSdk() });
    // McpServer forwards options to the inner protocol Server.
    const internals = mcp.server as unknown as ServerInternals;
    assert.deepEqual(internals._cacheHints, EXPECTED_CACHE_HINTS);
    assert.equal(internals._serverInfo.version, BSCS_MCP_VERSION);
    assert.equal(internals._serverInfo.name, "bscs");
  });
});

describe("portable cacheHints on tools/list and server/discover", () => {
  it("returns ttlMs 3600000 and cacheScope public for both methods", async () => {
    const handler = createBscsRemoteHandler({
      sdk: mockSdk(),
      allowedHosts: ["mcp.example.com"],
      allowedOrigins: ["https://mcp.example.com"],
      enforceModernEnvelope: true,
    });

    for (const method of ["tools/list", "server/discover"] as const) {
      const response = await handler(modernPost(method));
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
