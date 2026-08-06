import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CLIENT_CAPABILITIES_META_KEY,
  MAX_BODY_BYTES,
  MCP_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
  gateHttpRequest,
  readBodyWithCap,
  validateModernMcpPost,
  wrapMcpHttpHandler,
  type StructuredLog,
} from "../src/index.js";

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

describe("MCP HTTP headers / envelope", () => {
  it("accepts a valid tools/call envelope", () => {
    const body = modernBody("tools/call", "bscs_diagnose");
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/call",
        "mcp-name": "bscs_diagnose",
      },
      body: JSON.stringify(body),
    });
    assert.equal(validateModernMcpPost(request, body), null);
  });

  it("rejects protocol version mismatch", () => {
    const body = modernBody("tools/list");
    (body as { params: { _meta: Record<string, string> } }).params._meta[
      PROTOCOL_VERSION_META_KEY
    ] = "2025-11-25";
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/list",
      },
      body: "{}",
    });
    const res = validateModernMcpPost(request, body);
    assert.ok(res);
    assert.equal(res.status, 400);
  });

  it("requires Mcp-Name only for tools/call", () => {
    const listBody = modernBody("tools/list");
    const listReq = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/list",
      },
    });
    assert.equal(validateModernMcpPost(listReq, listBody), null);

    const callBody = modernBody("tools/call", "bscs_audit");
    const callReq = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/call",
        "mcp-name": "wrong",
      },
    });
    const res = validateModernMcpPost(callReq, callBody);
    assert.ok(res);
    assert.equal(res.status, 400);
  });

  it("requires object-valued clientCapabilities", () => {
    const body = modernBody("tools/list") as {
      params: { _meta: Record<string, unknown> };
    };
    body.params._meta[CLIENT_CAPABILITIES_META_KEY] = "nope";
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/list",
      },
    });
    const res = validateModernMcpPost(request, body);
    assert.ok(res);
  });
});

describe("HTTP gate + payload cap", () => {
  it("enforces host allowlist", () => {
    const request = new Request("https://evil.example/mcp", {
      method: "POST",
      headers: {
        host: "evil.example",
        "content-type": "application/json",
      },
      body: "{}",
    });
    const res = gateHttpRequest(request, {
      allowedHosts: ["mcp.example.com"],
      allowedOrigins: ["https://mcp.example.com"],
      requireHttps: true,
    });
    assert.ok(res);
    assert.equal(res.status, 403);
  });

  it("rejects bodies over 256 KiB", async () => {
    const oversized = "x".repeat(MAX_BODY_BYTES + 1);
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(oversized.length),
      },
      body: oversized,
    });
    const result = await readBodyWithCap(request);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.response.status, 413);
  });

  it("accepts bodies at the cap", async () => {
    const body = "y".repeat(1024);
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    const result = await readBodyWithCap(request);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.bytes, 1024);
  });

  it("rejects missing protocol version header", () => {
    const body = modernBody("tools/list");
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-method": "tools/list",
      },
    });
    const res = validateModernMcpPost(request, body);
    assert.ok(res);
    assert.equal(res.status, 400);
  });

  it("rejects missing clientCapabilities _meta", () => {
    const body = {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {
        _meta: {
          [PROTOCOL_VERSION_META_KEY]: MCP_PROTOCOL_VERSION,
        },
      },
    };
    const request = new Request("https://mcp.example.com/mcp", {
      method: "POST",
      headers: {
        "mcp-protocol-version": MCP_PROTOCOL_VERSION,
        "mcp-method": "tools/list",
      },
    });
    const res = validateModernMcpPost(request, body);
    assert.ok(res);
    assert.equal(res.status, 400);
  });
});

describe("wrapMcpHttpHandler structured logs", () => {
  const gate = {
    allowedHosts: ["mcp.example.com"],
    allowedOrigins: ["https://mcp.example.com"],
    requireHttps: true,
  };

  function modernHeaders(method: string, name?: string): HeadersInit {
    return {
      host: "mcp.example.com",
      origin: "https://mcp.example.com",
      "content-type": "application/json",
      accept: "application/json",
      "mcp-protocol-version": MCP_PROTOCOL_VERSION,
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {}),
    };
  }

  it("logs mcp_request with mcpMethod/mcpName, dual-write detail, and latencyMs", async () => {
    const logs: StructuredLog[] = [];
    const handler = wrapMcpHttpHandler(
      async () => new Response("{}", { status: 200 }),
      { ...gate, logger: (entry) => logs.push(entry) },
    );
    const body = modernBody("tools/call", "bscs_diagnose");
    const res = await handler(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: modernHeaders("tools/call", "bscs_diagnose"),
        body: JSON.stringify(body),
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(logs.length, 1);
    const entry = logs[0]!;
    assert.equal(entry.event, "mcp_request");
    assert.equal(entry.mcpMethod, "tools/call");
    assert.equal(entry.mcpName, "bscs_diagnose");
    assert.equal(entry.detail, entry.mcpMethod);
    assert.equal(typeof entry.latencyMs, "number");
    assert.ok(Number.isFinite(entry.latencyMs));
    assert.ok((entry.latencyMs as number) >= 0);
  });

  it("logs mcp_envelope_reject with reason-code detail and latencyMs", async () => {
    const logs: StructuredLog[] = [];
    const handler = wrapMcpHttpHandler(
      async () => new Response("{}", { status: 200 }),
      { ...gate, logger: (entry) => logs.push(entry) },
    );
    const body = modernBody("tools/list");
    const res = await handler(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: {
          ...modernHeaders("tools/call"),
          "mcp-method": "tools/call",
        },
        body: JSON.stringify(body),
      }),
    );
    assert.equal(res.status, 400);
    assert.equal(logs.length, 1);
    const entry = logs[0]!;
    assert.equal(entry.event, "mcp_envelope_reject");
    assert.equal(entry.mcpMethod, "tools/call");
    assert.equal(entry.detail, "mcp_method_mismatch");
    assert.equal(typeof entry.latencyMs, "number");
    assert.ok(Number.isFinite(entry.latencyMs));
  });

  it("logs http_gate_reject with latencyMs", async () => {
    const logs: StructuredLog[] = [];
    const handler = wrapMcpHttpHandler(
      async () => new Response("{}", { status: 200 }),
      { ...gate, logger: (entry) => logs.push(entry) },
    );
    const res = await handler(
      new Request("https://evil.example/mcp", {
        method: "POST",
        headers: {
          host: "evil.example",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    assert.equal(res.status, 403);
    assert.equal(logs.length, 1);
    const entry = logs[0]!;
    assert.equal(entry.event, "http_gate_reject");
    assert.equal(entry.detail, "gate");
    assert.equal(typeof entry.latencyMs, "number");
    assert.ok(Number.isFinite(entry.latencyMs));
  });

  it("logs payload_too_large with status 413 and latencyMs", async () => {
    const logs: StructuredLog[] = [];
    const handler = wrapMcpHttpHandler(
      async () => new Response("{}", { status: 200 }),
      { ...gate, logger: (entry) => logs.push(entry) },
    );
    const oversized = "x".repeat(MAX_BODY_BYTES + 1);
    const res = await handler(
      new Request("https://mcp.example.com/mcp", {
        method: "POST",
        headers: {
          host: "mcp.example.com",
          origin: "https://mcp.example.com",
          "content-type": "application/json",
          accept: "application/json",
          "content-length": String(oversized.length),
        },
        body: oversized,
      }),
    );
    assert.equal(res.status, 413);
    assert.equal(logs.length, 1);
    const entry = logs[0]!;
    assert.equal(entry.event, "payload_too_large");
    assert.equal(entry.status, 413);
    assert.equal(typeof entry.latencyMs, "number");
    assert.ok(Number.isFinite(entry.latencyMs));
  });
});
