import {
  AuthorizationError,
  type AuthRequest,
} from "@cloudflare/workers-oauth-provider";

import { requireAccessIdentity } from "./access.js";
import { clientRedirectResponse } from "./client-redirect.js";
import { validateConsentCsrf } from "./consent-csrf.js";
import { pollConsentReplayRedirect } from "./consent-replay.js";
import {
  consentSecurityHeaders,
  renderConsentPage,
} from "./consent-ui.js";
import {
  buildHostConsentCookie,
  clearHostConsentCookie,
  consentMaxAgeSeconds,
  isSameOriginPost,
  parseCookies,
  randomToken,
  sha256Hex,
} from "./crypto-util.js";
import {
  BSCS_SCOPE,
  CONSENT_COOKIE_NAME,
  CONSENT_TTL_MS,
  type WorkerEnv,
} from "./env.js";
import { assertOauthKvAvailable } from "./oauth-kv.js";
import { securityStateStub } from "./security-state-id.js";

function accessOptions(env: WorkerEnv) {
  return {
    teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
    audience: env.CF_ACCESS_AUD,
  };
}

function redirectHostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return "(invalid)";
  }
}

function consentRedirectKey(tokenHash: string): string {
  return `consent-redirect:${tokenHash}`;
}

async function issueConsentCookie(
  env: WorkerEnv,
  userId: string,
  oauthState: string,
): Promise<{ token: string; header: string }> {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const stub = securityStateStub(env);
  const res = await stub.fetch("https://security-state/consent/issue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenHash, userId, oauthState }),
  });
  if (!res.ok) {
    throw new Error("consent_issue_failed");
  }
  return {
    token,
    header: buildHostConsentCookie(token, consentMaxAgeSeconds()),
  };
}

async function consumeConsent(
  env: WorkerEnv,
  token: string,
  userId: string,
  oauthState: string,
): Promise<{ ok: boolean; redirectTo?: string; reason: string }> {
  const tokenHash = await sha256Hex(token);
  const stub = securityStateStub(env);
  const res = await stub.fetch("https://security-state/consent/consume", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tokenHash, userId, oauthState }),
  });
  let body: {
    ok?: boolean;
    redirectTo?: string;
    reason?: string;
    error?: string;
  } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    body = {};
  }
  if (body.ok === true) return { ok: true, reason: "ok" };
  const redirectTo =
    typeof body.redirectTo === "string" && body.redirectTo
      ? body.redirectTo
      : undefined;
  return {
    ok: false,
    reason: body.reason ?? body.error ?? `http_${res.status}`,
    ...(redirectTo ? { redirectTo } : {}),
  };
}

/** Persist callback URL in KV so duplicate Approve can replay without DO version skew. */
async function rememberConsentRedirect(
  env: WorkerEnv,
  token: string,
  userId: string,
  redirectTo: string,
): Promise<Response | null> {
  const blocked = assertOauthKvAvailable(env);
  if (blocked) return blocked;
  const tokenHash = await sha256Hex(token);
  await env.OAUTH_KV.put(consentRedirectKey(tokenHash), redirectTo, {
    expirationTtl: Math.max(60, Math.floor(CONSENT_TTL_MS / 1000)),
  });
  // Best-effort DO mirror (may 404 briefly across DO code rollouts).
  const stub = securityStateStub(env);
  void stub
    .fetch("https://security-state/consent/remember", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tokenHash, userId, redirectTo }),
    })
    .catch(() => {});
  return null;
}

async function lookupConsentRedirect(
  env: WorkerEnv,
  token: string,
): Promise<string | null> {
  if (assertOauthKvAvailable(env)) return null;
  const tokenHash = await sha256Hex(token);
  const fromKv = await env.OAUTH_KV.get(consentRedirectKey(tokenHash));
  if (fromKv) return fromKv;
  return null;
}

function denyRedirect(oauthRequest: AuthRequest): Response {
  const redirect = new URL(oauthRequest.redirectUri);
  redirect.searchParams.set("error", "access_denied");
  if (oauthRequest.state) redirect.searchParams.set("state", oauthRequest.state);
  if (oauthRequest.issuer) redirect.searchParams.set("iss", oauthRequest.issuer);
  return clientRedirectResponse(redirect.toString());
}

/**
 * Default handler: CF Access–protected /authorize (+ ?manage=1 grant list/revoke).
 * Machine OAuth endpoints (/token, /register, well-known) stay on the provider.
 */
export const authHandler: ExportedHandler<WorkerEnv> = {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/authorize" && url.searchParams.get("manage") === "1") {
      return handleManage(request, env);
    }

    if (url.pathname === "/authorize") {
      return handleAuthorize(request, env);
    }

    if (url.pathname === "/health") {
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  },
};

async function handleManage(request: Request, env: WorkerEnv): Promise<Response> {
  let identity;
  try {
    identity = await requireAccessIdentity(request, accessOptions(env));
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (request.method === "POST") {
    const form = await request.formData();
    const grantId = String(form.get("grant_id") ?? "");
    if (grantId) {
      await env.OAUTH_PROVIDER.revokeGrant(grantId, identity.userId);
    }
    return Response.redirect(`${env.PUBLIC_ORIGIN}/authorize?manage=1`, 302);
  }

  const grants = await env.OAUTH_PROVIDER.listUserGrants(identity.userId);
  const rows = grants.items
    .map(
      (g) =>
        `<tr><td>${escape(g.clientId)}</td><td>${escape((g.scope ?? []).join(" "))}</td>` +
        `<td><form method="post"><input type="hidden" name="grant_id" value="${escape(g.id)}">` +
        `<button type="submit">Revoke</button></form></td></tr>`,
    )
    .join("");

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<title>BSCS grants</title>
<style>body{font-family:system-ui;max-width:40rem;margin:2rem auto}button:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}</style>
</head><body>
<h1>Your grants</h1>
<p>Signed in as Access subject <code>${escape(identity.userId)}</code> (email never used as user id).</p>
<table><thead><tr><th>Client</th><th>Scope</th><th></th></tr></thead><tbody>${rows || "<tr><td colspan=3>No grants</td></tr>"}</tbody></table>
</body></html>`;

  return new Response(html, {
    headers: {
      ...consentSecurityHeaders(),
      "cache-control": "no-store",
    },
  });
}

function escape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function handleAuthorize(request: Request, env: WorkerEnv): Promise<Response> {
  let identity;
  try {
    identity = await requireAccessIdentity(request, accessOptions(env));
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (request.method === "GET") {
    let oauthRequest: AuthRequest;
    try {
      oauthRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
    } catch (error) {
      if (!(error instanceof AuthorizationError)) throw error;
      if (!error.redirectUri) {
        return new Response(error.description, { status: 400 });
      }
      const redirect = new URL(error.redirectUri);
      redirect.searchParams.set("error", error.code);
      redirect.searchParams.set("error_description", error.description);
      if (error.state) redirect.searchParams.set("state", error.state);
      if (error.issuer) redirect.searchParams.set("iss", error.issuer);
      return Response.redirect(redirect.toString(), 302);
    }

    const client = await env.OAUTH_PROVIDER.lookupClient(oauthRequest.clientId);
    if (!client) {
      return new Response("Unknown OAuth client", { status: 400 });
    }

    const oauthState = oauthRequest.state || "";
    const oauthQuery = urlSearchWithoutPath(request.url);
    const { token, header } = await issueConsentCookie(env, identity.userId, oauthState);
    const html = renderConsentPage({
      clientName: client.clientName || client.clientId,
      redirectHost: redirectHostOf(oauthRequest.redirectUri),
      scope: BSCS_SCOPE,
      csrfToken: token,
      oauthQuery,
    });

    const headers = new Headers(consentSecurityHeaders());
    headers.append("set-cookie", header);
    return new Response(html, { headers });
  }

  if (request.method === "POST") {
    if (!isSameOriginPost(request, env.PUBLIC_ORIGIN)) {
      console.log(
        JSON.stringify({
          event: "consent_forbidden_origin",
          origin: request.headers.get("origin"),
          secFetchSite: request.headers.get("sec-fetch-site"),
          secFetchMode: request.headers.get("sec-fetch-mode"),
          secFetchDest: request.headers.get("sec-fetch-dest"),
          host: request.headers.get("host"),
        }),
      );
      return new Response("Forbidden", { status: 403 });
    }

    const form = await request.formData();
    const decision = String(form.get("decision") ?? "");
    const csrf = String(form.get("csrf") ?? "");
    const oauthQuery = String(form.get("oauth_query") ?? "");
    const cookies = parseCookies(request.headers.get("cookie"));
    const cookieToken = cookies.get(CONSENT_COOKIE_NAME) ?? "";

    // Prefer cookie+form. Access on workers.dev may omit non-CF cookies on POST;
    // form CSRF + DO one-time consume still binds the grant (see consent-csrf.ts).
    const csrfCheck = validateConsentCsrf(csrf, cookieToken);
    if (!csrfCheck.ok) {
      console.log(
        JSON.stringify({
          event: "consent_invalid_csrf",
          reason: csrfCheck.reason,
          hasFormToken: Boolean(csrf),
          hasCookieToken: Boolean(cookieToken),
          formLen: csrf.length,
          cookieLen: cookieToken.length,
          cookieNames: [...cookies.keys()],
        }),
      );
      return new Response("Invalid CSRF", {
        status: 403,
        headers: { "set-cookie": clearHostConsentCookie() },
      });
    }

    // Reconstruct the authorization request from the original query.
    const reconstructed = new Request(`${env.PUBLIC_ORIGIN}/authorize?${oauthQuery}`, {
      method: "GET",
      headers: request.headers,
    });

    let oauthRequest: AuthRequest;
    try {
      oauthRequest = await env.OAUTH_PROVIDER.parseAuthRequest(reconstructed);
    } catch (error) {
      if (!(error instanceof AuthorizationError)) throw error;
      return new Response(error.description, { status: 400 });
    }

    const oauthState = oauthRequest.state || "";
    const consumed = await consumeConsent(env, csrf, identity.userId, oauthState);
    if (!consumed.ok) {
      let replayTo =
        consumed.redirectTo ?? (await lookupConsentRedirect(env, csrf));
      // Double-submit: first POST consumed but KV redirect not written yet.
      if (!replayTo && consumed.reason === "replay") {
        replayTo = await pollConsentReplayRedirect(
          () => lookupConsentRedirect(env, csrf),
        );
      }
      if (replayTo) {
        return clientRedirectResponse(replayTo);
      }
      return new Response("Consent expired or already used", {
        status: 400,
        headers: { "set-cookie": clearHostConsentCookie() },
      });
    }

    if (decision !== "approve") {
      return denyRedirect(oauthRequest);
    }

    // Missing scope (conformance suite) → grant exact bscs:use. Explicit other
    // scopes alone are rejected; never accept a substitute.
    const granted =
      oauthRequest.scope.length === 0
        ? [BSCS_SCOPE]
        : oauthRequest.scope.filter((s) => s === BSCS_SCOPE);
    if (granted.length === 0) {
      return new Response("scope bscs:use required", { status: 400 });
    }

    const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
      request: oauthRequest,
      userId: identity.userId,
      metadata: { clientName: oauthRequest.clientId },
      scope: granted,
      props: {
        userId: identity.userId,
      },
    });

    const kvBlocked = await rememberConsentRedirect(
      env,
      csrf,
      identity.userId,
      redirectTo,
    );
    if (kvBlocked) return kvBlocked;

    return clientRedirectResponse(redirectTo);
  }

  return new Response("Method not allowed", { status: 405 });
}

function urlSearchWithoutPath(href: string): string {
  const u = new URL(href);
  return u.search.startsWith("?") ? u.search.slice(1) : u.search;
}
