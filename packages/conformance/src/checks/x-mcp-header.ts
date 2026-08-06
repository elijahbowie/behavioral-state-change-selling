import { fromJsonSchema } from "@modelcontextprotocol/server";

/**
 * Prove that wrapping a raw JSON Schema with official `fromJsonSchema`
 * preserves the SEP-2243 `x-mcp-header` annotation on the wire shape.
 */
export function jsonSchemaWithXMcpHeader(): Record<string, unknown> {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    additionalProperties: false,
    required: ["region"],
    properties: {
      region: {
        type: "string",
        description: "Routing region mirrored into Mcp-Param-Region",
        "x-mcp-header": "Region",
      },
      note: {
        type: "string",
        description: "Body-only parameter (no header mirror)",
      },
    },
  };
}

export function assertXMcpHeaderPreserved(
  schema: Record<string, unknown> = jsonSchemaWithXMcpHeader(),
): {
  standard: ReturnType<typeof fromJsonSchema>;
  emitted: Record<string, unknown>;
  headerValue: unknown;
} {
  const standard = fromJsonSchema(schema);
  const emitted = standard["~standard"].jsonSchema.input({
    target: "draft-2020-12",
  }) as Record<string, unknown>;

  const properties = emitted.properties as
    | Record<string, Record<string, unknown>>
    | undefined;
  const region = properties?.["region"];
  const headerValue = region?.["x-mcp-header"];

  if (headerValue !== "Region") {
    throw new Error(
      `fromJsonSchema dropped or altered x-mcp-header (got ${JSON.stringify(headerValue)})`,
    );
  }

  return { standard, emitted, headerValue };
}

/**
 * Encode a tool argument into the Base64 form expected for `Mcp-Param-*`
 * headers per SEP-2243 (UTF-8 bytes → standard Base64).
 */
export function encodeMcpParamHeaderValue(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

export function mcpParamHeaderName(suffix: string): string {
  return `Mcp-Param-${suffix}`;
}

export function buildMcpParamHeaders(
  pairs: ReadonlyArray<{ suffix: string; value: string }>,
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const { suffix, value } of pairs) {
    headers[mcpParamHeaderName(suffix)] = encodeMcpParamHeaderValue(value);
  }
  return headers;
}
