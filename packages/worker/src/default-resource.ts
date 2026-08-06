import { BSCS_SCOPE, type WorkerEnv } from "./env.js";

/**
 * Official MCP auth conformance (and some incomplete clients) omit RFC 8707
 * `resource` and/or `scope` on authorize/token. With a single configured MCP
 * resource and exact scope `bscs:use`, default missing params so the AS still
 * binds the grant/token correctly.
 *
 * Explicit wrong resource/scope values are not rewritten here; other scopes are
 * never accepted as substitutes for `bscs:use`.
 */
export async function withDefaultResource(
  request: Request,
  env: WorkerEnv,
): Promise<Request> {
  const resource = env.MCP_RESOURCE;
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/authorize" && request.method === "GET") {
    let changed = false;
    if (resource && !url.searchParams.has("resource")) {
      url.searchParams.set("resource", resource);
      changed = true;
    }
    const scope = url.searchParams.get("scope");
    if (!scope || !scope.trim()) {
      url.searchParams.set("scope", BSCS_SCOPE);
      changed = true;
    }
    return changed ? new Request(url.toString(), request) : request;
  }

  // Token exchange only — never rewrite POST /authorize (that is the consent form).
  if (path === "/token" && request.method === "POST") {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("application/x-www-form-urlencoded")) {
      return request;
    }
    const body = await request.text();
    const params = new URLSearchParams(body);
    let changed = false;
    if (resource && !params.has("resource")) {
      params.set("resource", resource);
      changed = true;
    }
    const scope = params.get("scope");
    if (!scope || !scope.trim()) {
      params.set("scope", BSCS_SCOPE);
      changed = true;
    }
    if (!changed) {
      return new Request(request.url, {
        method: "POST",
        headers: request.headers,
        body,
      });
    }
    return new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: params.toString(),
    });
  }

  return request;
}
