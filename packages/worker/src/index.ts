import { OAuthProvider } from "@cloudflare/workers-oauth-provider";

import { authHandler } from "./auth-handler.js";
import { assertDcrAllowed } from "./dcr.js";
import { withDefaultResource } from "./default-resource.js";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  BSCS_SCOPE,
  CLIENT_REGISTRATION_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  type WorkerEnv,
} from "./env.js";
import { mcpApiHandler } from "./mcp-api.js";
import { SecurityState } from "./security-state.js";

export { SecurityState };

function providerForEnv(env: WorkerEnv): OAuthProvider<WorkerEnv> {
  return new OAuthProvider<WorkerEnv>({
    apiRoute: "/mcp",
    apiHandler: {
      fetch: (request, env, ctx) => mcpApiHandler.fetch!(request, env, ctx),
    },
    defaultHandler: {
      fetch: (request, env, ctx) => authHandler.fetch!(request, env, ctx),
    },

    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/token",
    // CIMD preferred; DCR kept as compatibility fallback.
    clientRegistrationEndpoint: "/register",

    scopesSupported: [BSCS_SCOPE],
    accessTokenTTL: ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTTL: REFRESH_TOKEN_TTL_SECONDS,
    clientRegistrationTTL: CLIENT_REGISTRATION_TTL_SECONDS,

    allowImplicitFlow: false,
    allowPlainPKCE: false,
    allowTokenExchangeGrant: false,
    resourceMatchOriginOnly: false,
    clientIdMetadataDocumentEnabled: true,

    resourceMetadata: {
      resource: env.MCP_RESOURCE,
      authorization_servers: [env.PUBLIC_ORIGIN],
      scopes_supported: [BSCS_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Behavioral State-Change Selling MCP",
    },

    clientRegistrationCallback: async ({ request }) => {
      const blocked = await assertDcrAllowed(env, request);
      if (blocked) {
        return {
          code: "temporarily_unavailable",
          description: "DCR unavailable",
          status: blocked.status === 429 ? 429 : 503,
        };
      }
      return;
    },
  });
}

const worker = {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const withResource = await withDefaultResource(request, env);
    return providerForEnv(env).fetch(withResource, env, ctx);
  },

  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const result = await providerForEnv(env).purgeExpiredData(env, {
      batchSize: 100,
    });
    console.log(JSON.stringify({ event: "purge_expired_data", done: result.done }));

    try {
      const stub = env.SECURITY_STATE.get(env.SECURITY_STATE.idFromName("singleton"));
      await stub.fetch("https://security-state/consent/cleanup", { method: "POST" });
    } catch {
      console.log(JSON.stringify({ event: "consent_cleanup_failed" }));
    }
  },
};

export default worker;
