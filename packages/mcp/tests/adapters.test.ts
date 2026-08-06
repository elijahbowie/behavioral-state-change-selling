import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  TOOL_NAMES,
  createBscsMcpServer,
  invokeSdkTool,
  type BscsSdkClient,
  type SdkWireResult,
} from "../src/index.js";

function ok(data: unknown): SdkWireResult {
  return { ok: true, data, warnings: [], meta: { v: 1 } };
}

function fail(code: string, message: string): SdkWireResult {
  return {
    ok: false,
    error: { code, message },
    warnings: [],
    meta: {},
  };
}

function mockSdk(overrides: Partial<BscsSdkClient> = {}): BscsSdkClient {
  const base: BscsSdkClient = {
    diagnose: async () => ok({ candidates: [] }),
    design: async () => ok({ status: "pass" }),
    audit: async () => ok({ status: "pass" }),
    evaluate: async () => ok({ successful: null }),
    calculate: async () => ok({ value: "1" }),
    reference: async () => ok({ entries: [] }),
  };
  return { ...base, ...overrides };
}

describe("MCP tool registration", () => {
  it("registers exactly the six BSCS tools", () => {
    assert.deepEqual([...TOOL_NAMES], [
      "bscs_diagnose",
      "bscs_design",
      "bscs_audit",
      "bscs_evaluate",
      "bscs_calculate",
      "bscs_reference",
    ]);
    const server = createBscsMcpServer({ sdk: mockSdk() });
    assert.ok(server);
  });

  it("production capabilities are tools-only (no resources/prompts/sampling/elicitation)", () => {
    // Hard contract: only six bscs_* tools; no resource/prompt/conformance names.
    assert.equal(TOOL_NAMES.length, 6);
    for (const name of TOOL_NAMES) {
      assert.match(name, /^bscs_/);
      assert.equal(name.includes("resource"), false);
      assert.equal(name.includes("prompt"), false);
      assert.equal(name.includes("conformance"), false);
      assert.equal(name.includes("sample"), false);
      assert.equal(name.includes("elicit"), false);
    }
    const server = createBscsMcpServer({ sdk: mockSdk() });
    assert.ok(server);
  });
});

describe("SDK adapter", () => {
  it("returns identical JSON in structuredContent and text; ok:false → isError", async () => {
    const payload = fail("INVALID_INPUT", "bad");
    const result = await invokeSdkTool({
      sdk: mockSdk({ diagnose: () => payload }),
      operation: "diagnose",
      args: {},
      correlationId: "cid-1",
      logger: () => {},
    });
    assert.equal(result.isError, true);
    assert.deepEqual(result.structuredContent, payload);
    assert.equal(result.content?.[0]?.type, "text");
    assert.equal(
      (result.content?.[0] as { type: "text"; text: string }).text,
      JSON.stringify(payload),
    );
  });

  it("maps ok:true without isError", async () => {
    const payload = ok({ x: 1 });
    const result = await invokeSdkTool({
      sdk: mockSdk({ design: () => payload }),
      operation: "design",
      args: { id: "a" },
      logger: () => {},
    });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, payload);
  });

  it("redacts SDK rejections to INTERNAL_ERROR + correlation ID", async () => {
    const logs: unknown[] = [];
    const result = await invokeSdkTool({
      sdk: mockSdk({
        audit: async () => {
          throw new Error("secret stack trace with token=abc");
        },
      }),
      operation: "audit",
      args: {},
      correlationId: "corr-redact",
      logger: (e) => logs.push(e),
    });
    assert.equal(result.isError, true);
    const structured = result.structuredContent as SdkWireResult;
    assert.equal(structured.ok, false);
    assert.equal(structured.error?.code, "INTERNAL_ERROR");
    assert.equal(structured.error?.correlationId, "corr-redact");
    assert.equal(structured.error?.message, "Internal error");
    const text = (result.content?.[0] as { text: string }).text;
    assert.equal(text.includes("secret"), false);
    assert.equal(text.includes("token=abc"), false);
    assert.equal(JSON.stringify(logs).includes("token=abc"), false);
  });

  it("delegates all six operations", async () => {
    const calls: string[] = [];
    const sdk = mockSdk({
      diagnose: async (i) => {
        calls.push("diagnose");
        return ok(i);
      },
      design: async (i) => {
        calls.push("design");
        return ok(i);
      },
      audit: async (i) => {
        calls.push("audit");
        return ok(i);
      },
      evaluate: async (i) => {
        calls.push("evaluate");
        return ok(i);
      },
      calculate: async (i) => {
        calls.push("calculate");
        return ok(i);
      },
      reference: async (i) => {
        calls.push("reference");
        return ok(i);
      },
    });
    for (const op of [
      "diagnose",
      "design",
      "audit",
      "evaluate",
      "calculate",
      "reference",
    ] as const) {
      await invokeSdkTool({ sdk, operation: op, args: { op }, logger: () => {} });
    }
    assert.deepEqual(calls, [
      "diagnose",
      "design",
      "audit",
      "evaluate",
      "calculate",
      "reference",
    ]);
  });
});
