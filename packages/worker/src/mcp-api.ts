import {
  createBscsMcpServer,
  wrapMcpHttpHandler,
  loadBscsSdkClient,
  type BscsSdkClient,
} from "@entrepreneurialimpactcollective/bscs-mcp";
import { createMcpHandler } from "agents/mcp/server";

import type { WorkerEnv } from "./env.js";

export type McpApiProps = {
  userId: string;
};

let cachedSdk: BscsSdkClient | null = null;

function resolveSdk(): BscsSdkClient {
  if (cachedSdk) return cachedSdk;
  cachedSdk = loadBscsSdkClient();
  return cachedSdk;
}

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Protected MCP API: Cloudflare createMcpHandler with fresh server per request.
 */
export async function handleMcpApi(
  request: Request,
  env: WorkerEnv,
  _ctx: ExecutionContext,
): Promise<Response> {
  const sdk = resolveSdk();
  const allowedHosts = parseList(env.ALLOWED_HOSTS);
  const allowedOrigins = parseList(env.ALLOWED_ORIGINS);

  const mcpFetch = createMcpHandler(
    () =>
      createBscsMcpServer({
        sdk,
        name: "bscs",
        version: "0.0.0",
      }),
    {
      legacy: "reject",
      allowedHostnames: allowedHosts,
      allowedOriginHostnames: allowedOrigins,
    },
  );

  const wrapped = wrapMcpHttpHandler(
    (req) => mcpFetch(req, env, _ctx),
    {
      allowedHosts,
      allowedOrigins,
      requireHttps: true,
      enforceModernEnvelope: true,
    },
  );

  return wrapped(request);
}

/** ExportedHandler shape for OAuthProvider apiHandler. */
export const mcpApiHandler: ExportedHandler<WorkerEnv> = {
  fetch(request, env, ctx) {
    return handleMcpApi(request, env, ctx);
  },
};

/** Test helper: inject SDK without loading @entrepreneurialimpactcollective/bscs-sdk. */
export function setMcpSdkForTests(sdk: BscsSdkClient | null): void {
  cachedSdk = sdk;
}
