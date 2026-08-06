/** Shared MCP / Worker HTTP constants. */

export const MCP_PROTOCOL_VERSION = "2026-07-28";

export const PROTOCOL_VERSION_META_KEY =
  "io.modelcontextprotocol/protocolVersion" as const;

export const CLIENT_CAPABILITIES_META_KEY =
  "io.modelcontextprotocol/clientCapabilities" as const;

/** Maximum accepted HTTP request body size (256 KiB). */
export const MAX_BODY_BYTES = 256 * 1024;

export const JSON_CONTENT_TYPES = [
  "application/json",
  "application/json; charset=utf-8",
] as const;
