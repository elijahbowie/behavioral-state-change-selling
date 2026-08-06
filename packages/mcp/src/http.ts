import {
  CLIENT_CAPABILITIES_META_KEY,
  JSON_CONTENT_TYPES,
  MAX_BODY_BYTES,
  MCP_PROTOCOL_VERSION,
  PROTOCOL_VERSION_META_KEY,
} from "./constants.js";

export type HttpGateOptions = {
  allowedHosts: readonly string[];
  allowedOrigins: readonly string[];
  requireHttps?: boolean;
  maxBodyBytes?: number;
};

export type StructuredLog = {
  level: "info" | "warn" | "error";
  event: string;
  method?: string;
  path?: string;
  status?: number;
  correlationId?: string;
  mcpMethod?: string;
  mcpName?: string;
  latencyMs?: number;
  /** Never include Authorization, cookies, tokens, or raw bodies. */
  detail?: string;
};

export type StructuredLogger = (entry: StructuredLog) => void;

const defaultHttpLogger: StructuredLogger = (entry) => {
  console.error(JSON.stringify(entry));
};

function header(request: Request, name: string): string | null {
  return request.headers.get(name);
}

function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const essence = value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return essence === "application/json" || JSON_CONTENT_TYPES.some((t) => t === value.toLowerCase());
}

function hostAllowed(host: string, allowlist: readonly string[]): boolean {
  const normalized = host.toLowerCase();
  return allowlist.some((entry) => entry.toLowerCase() === normalized);
}

function originAllowed(origin: string | null, allowlist: readonly string[]): boolean {
  if (allowlist.length === 0) return origin === null || origin === "null";
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return allowlist.some(
      (entry) =>
        entry.toLowerCase() === origin.toLowerCase() ||
        entry.toLowerCase() === url.host.toLowerCase(),
    );
  } catch {
    return false;
  }
}

export type BodyReadResult =
  | { ok: true; text: string; bytes: number }
  | { ok: false; response: Response };

/**
 * Read request body with a hard byte cap. Fail closed over the limit.
 */
export async function readBodyWithCap(
  request: Request,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<BodyReadResult> {
  const contentLength = header(request, "content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: new Response(JSON.stringify({ error: "payload_too_large" }), {
          status: 413,
          headers: { "content-type": "application/json", connection: "close" },
        }),
      };
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return { ok: true, text: "", bytes: 0 };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // ignore cancel errors
      }
      return {
        ok: false,
        response: new Response(JSON.stringify({ error: "payload_too_large" }), {
          status: 413,
          headers: { "content-type": "application/json", connection: "close" },
        }),
      };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged), bytes: total };
}

/**
 * Validate modern MCP HTTP POST envelope headers + body meta keys.
 * Returns null when valid; otherwise an error Response.
 */
export function validateModernMcpPost(
  request: Request,
  body: unknown,
): Response | null {
  const protocolHeader = header(request, "mcp-protocol-version");
  if (protocolHeader !== MCP_PROTOCOL_VERSION) {
    return jsonError(400, "unsupported_protocol_version", {
      expected: MCP_PROTOCOL_VERSION,
    });
  }

  const methodHeader = header(request, "mcp-method");
  if (!methodHeader) {
    return jsonError(400, "missing_mcp_method");
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("method" in body) ||
    typeof (body as { method: unknown }).method !== "string"
  ) {
    return jsonError(400, "invalid_jsonrpc");
  }

  const rpcMethod = (body as { method: string }).method;
  if (rpcMethod !== methodHeader) {
    return jsonError(400, "mcp_method_mismatch");
  }

  if (rpcMethod === "tools/call") {
    const nameHeader = header(request, "mcp-name");
    const params = (body as { params?: { name?: unknown } }).params;
    const bodyName = params && typeof params.name === "string" ? params.name : undefined;
    if (!nameHeader || !bodyName || nameHeader !== bodyName) {
      return jsonError(400, "mcp_name_mismatch");
    }
  }

  const params = (body as { params?: { _meta?: Record<string, unknown> } }).params;
  const meta = params?._meta;
  if (!meta || typeof meta !== "object") {
    return jsonError(400, "missing_meta_envelope");
  }

  if (meta[PROTOCOL_VERSION_META_KEY] !== MCP_PROTOCOL_VERSION) {
    return jsonError(400, "protocol_version_meta_mismatch");
  }

  const caps = meta[CLIENT_CAPABILITIES_META_KEY];
  if (caps === null || typeof caps !== "object" || Array.isArray(caps)) {
    return jsonError(400, "client_capabilities_required");
  }

  return null;
}

function jsonError(
  status: number,
  error: string,
  extra?: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify({ error, ...extra }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Gate HTTPS, Host/Origin allowlists, and JSON content negotiation.
 */
export function gateHttpRequest(
  request: Request,
  options: HttpGateOptions,
): Response | null {
  const url = new URL(request.url);

  if (options.requireHttps !== false && url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    return jsonError(400, "https_required");
  }

  const host = header(request, "host");
  if (!host || !hostAllowed(host.split(":")[0] ?? host, options.allowedHosts)) {
    return jsonError(403, "host_not_allowed");
  }

  const origin = header(request, "origin");
  if (origin && !originAllowed(origin, options.allowedOrigins)) {
    return jsonError(403, "origin_not_allowed");
  }

  if (request.method === "POST") {
    const contentType = header(request, "content-type");
    if (!isJsonContentType(contentType)) {
      return jsonError(415, "unsupported_media_type");
    }
    const accept = header(request, "accept");
    if (
      accept &&
      accept !== "*/*" &&
      !accept.split(",").some((part) => {
        const essence = part.split(";", 1)[0]?.trim().toLowerCase() ?? "";
        return essence === "application/json" || essence === "*/*";
      })
    ) {
      return jsonError(406, "not_acceptable");
    }
  }

  return null;
}

export type WrapHandlerOptions = HttpGateOptions & {
  logger?: StructuredLogger;
  /** When true, run modern MCP POST envelope checks after parsing JSON. */
  enforceModernEnvelope?: boolean;
};

/**
 * Wrap an MCP fetch handler with allowlists, body cap, and redacted logging.
 */
export function wrapMcpHttpHandler(
  inner: (request: Request, ...rest: unknown[]) => Promise<Response> | Response,
  options: WrapHandlerOptions,
): (request: Request, ...rest: unknown[]) => Promise<Response> {
  const logger = options.logger ?? defaultHttpLogger;
  const maxBody = options.maxBodyBytes ?? MAX_BODY_BYTES;

  return async (request, ...rest) => {
    const t0 = Date.now();
    const correlationId = crypto.randomUUID();
    const url = new URL(request.url);
    const mcpMethod = header(request, "mcp-method") ?? undefined;
    const mcpName = header(request, "mcp-name") ?? undefined;

    const gated = gateHttpRequest(request, options);
    if (gated) {
      logger({
        level: "warn",
        event: "http_gate_reject",
        method: request.method,
        path: url.pathname,
        status: gated.status,
        correlationId,
        latencyMs: Date.now() - t0,
        ...(mcpMethod ? { mcpMethod } : {}),
        ...(mcpName ? { mcpName } : {}),
        detail: "gate",
      });
      return gated;
    }

    if (request.method === "POST") {
      const bodyResult = await readBodyWithCap(request, maxBody);
      if (!bodyResult.ok) {
        logger({
          level: "warn",
          event: "payload_too_large",
          method: request.method,
          path: url.pathname,
          status: 413,
          correlationId,
          latencyMs: Date.now() - t0,
          ...(mcpMethod ? { mcpMethod } : {}),
          ...(mcpName ? { mcpName } : {}),
        });
        return bodyResult.response;
      }

      let parsed: unknown = undefined;
      if (bodyResult.text.length > 0) {
        try {
          parsed = JSON.parse(bodyResult.text) as unknown;
        } catch {
          return jsonError(400, "invalid_json");
        }
      }

      if (options.enforceModernEnvelope !== false && parsed !== undefined) {
        const envelopeError = validateModernMcpPost(request, parsed);
        if (envelopeError) {
          let detail: string | undefined;
          try {
            const errBody = (await envelopeError.clone().json()) as {
              error?: unknown;
            };
            if (typeof errBody.error === "string") detail = errBody.error;
          } catch {
            // ignore parse failures; still emit reject log
          }
          logger({
            level: "warn",
            event: "mcp_envelope_reject",
            method: request.method,
            path: url.pathname,
            status: envelopeError.status,
            correlationId,
            latencyMs: Date.now() - t0,
            ...(mcpMethod ? { mcpMethod } : {}),
            ...(mcpName ? { mcpName } : {}),
            ...(detail ? { detail } : {}),
          });
          return envelopeError;
        }
      }

      const rebuilt = new Request(
        request.url,
        bodyResult.text.length > 0
          ? {
              method: request.method,
              headers: request.headers,
              body: bodyResult.text,
            }
          : {
              method: request.method,
              headers: request.headers,
            },
      );

      const response = await inner(rebuilt, ...rest);
      logger({
        level: "info",
        event: "mcp_request",
        method: request.method,
        path: url.pathname,
        status: response.status,
        correlationId,
        latencyMs: Date.now() - t0,
        ...(mcpMethod ? { mcpMethod, detail: mcpMethod } : {}),
        ...(mcpName ? { mcpName } : {}),
      });
      return response;
    }

    const response = await inner(request, ...rest);
    logger({
      level: "info",
      event: "mcp_request",
      method: request.method,
      path: url.pathname,
      status: response.status,
      correlationId,
      latencyMs: Date.now() - t0,
      ...(mcpMethod ? { mcpMethod, detail: mcpMethod } : {}),
      ...(mcpName ? { mcpName } : {}),
    });
    return response;
  };
}
