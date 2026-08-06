import { createMcpHandler } from "@modelcontextprotocol/server";

import { createBscsMcpServerFactory, type CreateBscsMcpServerOptions } from "./server.js";
import {
  wrapMcpHttpHandler,
  type WrapHandlerOptions,
} from "./http.js";

export type CreateBscsRemoteHandlerOptions = CreateBscsMcpServerOptions &
  WrapHandlerOptions & {
    /** Passed to MCP createMcpHandler — production uses reject. */
    legacy?: "reject" | "stateless";
  };

/**
 * Fresh-server-per-request HTTP handler (MCP TS 2026-07-28 path).
 * Prefer Cloudflare `agents/mcp/server` `createMcpHandler` in the Worker;
 * this export is the portable SDK equivalent for tests and non-Workers runtimes.
 */
export function createBscsRemoteHandler(options: CreateBscsRemoteHandlerOptions) {
  const factory = createBscsMcpServerFactory({
    sdk: options.sdk,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.version !== undefined ? { version: options.version } : {}),
    ...(options.logger !== undefined ? { logger: options.logger } : {}),
  });

  const mcpHandler = createMcpHandler(factory, {
    legacy: options.legacy ?? "reject",
  });

  return wrapMcpHttpHandler(
    (request) => mcpHandler.fetch(request),
    {
      allowedHosts: options.allowedHosts,
      allowedOrigins: options.allowedOrigins,
      ...(options.requireHttps !== undefined
        ? { requireHttps: options.requireHttps }
        : {}),
      ...(options.maxBodyBytes !== undefined
        ? { maxBodyBytes: options.maxBodyBytes }
        : {}),
      ...(options.logger !== undefined
        ? {
            logger: (entry) => {
              // Reuse adapter logger channel only for structured HTTP events via console.
              console.error(JSON.stringify(entry));
            },
          }
        : {}),
      ...(options.enforceModernEnvelope !== undefined
        ? { enforceModernEnvelope: options.enforceModernEnvelope }
        : {}),
    },
  );
}
