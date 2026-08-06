/**
 * Worker environment bindings and secrets.
 * OAUTH_KV is provisioned per environment (dev / staging / production).
 */
export type WorkerEnv = {
  OAUTH_KV: KVNamespace;
  SECURITY_STATE: DurableObjectNamespace;
  /** HMAC secret for DCR actor hashing — fail-closed if missing. */
  DCR_HMAC_SECRET: string;
  /** Cloudflare Access team domain, e.g. `myteam.cloudflareaccess.com`. */
  CF_ACCESS_TEAM_DOMAIN: string;
  /** Access application audience (AUD tag). */
  CF_ACCESS_AUD: string;
  /** Canonical public origin, e.g. `https://mcp.example.com`. */
  PUBLIC_ORIGIN: string;
  /** Canonical MCP resource URI (RFC 8707), e.g. `https://mcp.example.com/mcp`. */
  MCP_RESOURCE: string;
  /** Comma-separated allowed Host header values. */
  ALLOWED_HOSTS: string;
  /** Comma-separated allowed Origin values (or hosts). */
  ALLOWED_ORIGINS: string;
  /** Injected by workers-oauth-provider. */
  OAUTH_PROVIDER: import("@cloudflare/workers-oauth-provider").OAuthHelpers;
};

export const BSCS_SCOPE = "bscs:use" as const;

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1h
export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30d
export const CLIENT_REGISTRATION_TTL_SECONDS = 60 * 60 * 24 * 90; // 90d

export const CONSENT_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const CONSENT_COOKIE_NAME = "__Host-bscs-consent";

export const DCR_GLOBAL_LIMIT = 30; // per minute
export const DCR_ACTOR_LIMIT = 5; // per minute
