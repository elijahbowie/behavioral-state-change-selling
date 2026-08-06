import { describe, expect, it } from "vitest";
import {
  assertXMcpHeaderPreserved,
  buildMcpParamHeaders,
  encodeMcpParamHeaderValue,
  mcpParamHeaderName,
} from "../src/checks/x-mcp-header.js";

describe("x-mcp-header + fromJsonSchema", () => {
  it("preserves raw x-mcp-header through official fromJsonSchema", () => {
    const { headerValue, emitted } = assertXMcpHeaderPreserved();
    expect(headerValue).toBe("Region");
    const props = emitted.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(props.region?.["x-mcp-header"]).toBe("Region");
    expect(props.note?.["x-mcp-header"]).toBeUndefined();
  });

  it("builds Mcp-Param-* Base64 headers for mirrored values", () => {
    expect(mcpParamHeaderName("Region")).toBe("Mcp-Param-Region");
    expect(encodeMcpParamHeaderValue("us-east")).toBe(
      Buffer.from("us-east", "utf8").toString("base64"),
    );
    expect(
      buildMcpParamHeaders([{ suffix: "Region", value: "us-east" }]),
    ).toEqual({
      "Mcp-Param-Region": Buffer.from("us-east", "utf8").toString("base64"),
    });
  });
});
