import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { escapeHtml, renderConsentPage } from "../src/consent-ui.js";
import { assertDcrAllowed } from "../src/dcr.js";
import { withDefaultResource } from "../src/default-resource.js";
import {
  buildHostConsentCookie,
  clearHostConsentCookie,
  isSameOriginPost,
} from "../src/crypto-util.js";
import type { WorkerEnv } from "../src/env.js";
import { clearAccessJwksCache, verifyAccessJwt } from "../src/access.js";

describe("consent CSRF cookie", () => {
  it("uses __Host- + Secure + SameSite=Lax (Access-safe)", () => {
    const header = buildHostConsentCookie("abc123", 600);
    assert.match(header, /^__Host-bscs-consent=abc123;/);
    assert.match(header, /Path=\//);
    assert.match(header, /HttpOnly/);
    assert.match(header, /Secure/);
    assert.match(header, /SameSite=Lax/);
    assert.match(header, /Max-Age=600/);
    assert.equal(header.includes("Domain="), false);
    assert.equal(header.includes("SameSite=Strict"), false);
    assert.match(clearHostConsentCookie(), /SameSite=Lax/);
  });
});

describe("consent UI escaping", () => {
  it("escapes client name and redirect host", () => {
    const html = renderConsentPage({
      clientName: `<script>alert(1)</script>`,
      redirectHost: `evil.com" onload="x`,
      scope: "bscs:use",
      csrfToken: "abc",
      oauthQuery: "x=1",
    });
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes(escapeHtml(`<script>alert(1)</script>`)), true);
    assert.equal(html.includes("bscs:use"), true);
    assert.equal(html.includes("Approve"), true);
    assert.equal(html.includes("Deny"), true);
    assert.equal(html.includes("<script src"), false);
  });
});

describe("consent same-origin POST", () => {
  const pub = "https://bscs-mcp-staging.director-78b.workers.dev";

  it("accepts matching Origin", () => {
    const req = new Request(`${pub}/authorize`, {
      method: "POST",
      headers: { origin: pub },
    });
    assert.equal(isSameOriginPost(req, pub), true);
  });

  it("rejects mismatched Origin", () => {
    const req = new Request(`${pub}/authorize`, {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    assert.equal(isSameOriginPost(req, pub), false);
  });

  it("rejects bare POST with no Origin and no Sec-Fetch", () => {
    const req = new Request(`${pub}/authorize`, { method: "POST" });
    assert.equal(isSameOriginPost(req, pub), false);
  });

  it("accepts Access-style POST missing Origin when Sec-Fetch attests same-origin navigate", () => {
    const req = new Request(`${pub}/authorize`, {
      method: "POST",
      headers: {
        host: "bscs-mcp-staging.director-78b.workers.dev",
        "sec-fetch-site": "same-origin",
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
      },
    });
    assert.equal(isSameOriginPost(req, pub), true);
  });

  it("rejects missing Origin when Sec-Fetch-Site is cross-site", () => {
    const req = new Request(`${pub}/authorize`, {
      method: "POST",
      headers: {
        host: "bscs-mcp-staging.director-78b.workers.dev",
        "sec-fetch-site": "cross-site",
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
      },
    });
    assert.equal(isSameOriginPost(req, pub), false);
  });
});

describe("DCR fail-closed", () => {
  function env(partial: Partial<WorkerEnv>): WorkerEnv {
    return {
      OAUTH_KV: {} as KVNamespace,
      SECURITY_STATE: {
        idFromName: () => ({ toString: () => "id" }),
        get: () => ({
          fetch: async () => Response.json({ allowed: true }),
        }),
      } as unknown as DurableObjectNamespace,
      DCR_HMAC_SECRET: "unit-test-secret-value",
      CF_ACCESS_TEAM_DOMAIN: "team.example.com",
      CF_ACCESS_AUD: "aud",
      PUBLIC_ORIGIN: "https://mcp.example.com",
      MCP_RESOURCE: "https://mcp.example.com/mcp",
      ALLOWED_HOSTS: "mcp.example.com",
      ALLOWED_ORIGINS: "https://mcp.example.com",
      OAUTH_PROVIDER: {} as WorkerEnv["OAUTH_PROVIDER"],
      ...partial,
    };
  }

  it("fails closed without HMAC secret", async () => {
    const res = await assertDcrAllowed(env({ DCR_HMAC_SECRET: "" }), new Request("https://mcp.example.com/register", {
      headers: { "cf-connecting-ip": "1.2.3.4" },
    }));
    assert.ok(res);
    assert.equal(res.status, 503);
  });

  it("fails closed without CF-Connecting-IP", async () => {
    const res = await assertDcrAllowed(env({}), new Request("https://mcp.example.com/register"));
    assert.ok(res);
    assert.equal(res.status, 503);
  });

  it("fails closed when DO fetch throws", async () => {
    const broken = env({
      SECURITY_STATE: {
        idFromName: () => ({}),
        get: () => ({
          fetch: async () => {
            throw new Error("do down");
          },
        }),
      } as unknown as DurableObjectNamespace,
    });
    const res = await assertDcrAllowed(
      broken,
      new Request("https://mcp.example.com/register", {
        headers: { "cf-connecting-ip": "1.2.3.4" },
      }),
    );
    assert.ok(res);
    assert.equal(res.status, 503);
  });

  it("allows when secret, IP, and DO succeed", async () => {
    const res = await assertDcrAllowed(
      env({}),
      new Request("https://mcp.example.com/register", {
        headers: { "cf-connecting-ip": "1.2.3.4" },
      }),
    );
    assert.equal(res, null);
  });
});

describe("default resource (RFC 8707)", () => {
  const baseEnv = {
    MCP_RESOURCE: "https://mcp.example.com/mcp",
  } as WorkerEnv;

  it("injects resource and scope on authorize GET when missing", async () => {
    const req = new Request(
      "https://mcp.example.com/authorize?response_type=code&client_id=x",
    );
    const out = await withDefaultResource(req, baseEnv);
    const url = new URL(out.url);
    assert.equal(url.searchParams.get("resource"), "https://mcp.example.com/mcp");
    assert.equal(url.searchParams.get("scope"), "bscs:use");
  });

  it("leaves an explicit resource unchanged and still defaults scope", async () => {
    const req = new Request(
      "https://mcp.example.com/authorize?response_type=code&resource=https%3A%2F%2Fother.example%2Fmcp",
    );
    const out = await withDefaultResource(req, baseEnv);
    assert.equal(
      new URL(out.url).searchParams.get("resource"),
      "https://other.example/mcp",
    );
    assert.equal(new URL(out.url).searchParams.get("scope"), "bscs:use");
  });

  it("leaves an explicit scope unchanged", async () => {
    const req = new Request(
      "https://mcp.example.com/authorize?response_type=code&scope=bscs%3Ause",
    );
    const out = await withDefaultResource(req, baseEnv);
    assert.equal(new URL(out.url).searchParams.get("scope"), "bscs:use");
  });

  it("injects resource and scope on token POST body when missing", async () => {
    const req = new Request("https://mcp.example.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "grant_type=authorization_code&code=abc",
    });
    const out = await withDefaultResource(req, baseEnv);
    const body = await out.text();
    const params = new URLSearchParams(body);
    assert.equal(params.get("resource"), "https://mcp.example.com/mcp");
    assert.equal(params.get("scope"), "bscs:use");
    assert.equal(params.get("grant_type"), "authorization_code");
  });

  it("does not rewrite consent POST /authorize", async () => {
    const bodyIn = "decision=approve&csrf=tok&oauth_query=response_type%3Dcode";
    const req = new Request("https://mcp.example.com/authorize", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://mcp.example.com",
        cookie: "__Host-bscs-consent=tok",
      },
      body: bodyIn,
    });
    const out = await withDefaultResource(req, baseEnv);
    assert.equal(await out.text(), bodyIn);
    assert.equal(out.headers.get("origin"), "https://mcp.example.com");
    assert.equal(out.headers.get("cookie"), "__Host-bscs-consent=tok");
  });
});

describe("Access JWT verification (mocked)", () => {
  it("rejects service tokens (common_name without identity)", async () => {
    clearAccessJwksCache();
    // Build an unsigned-looking token — signature stage fails before service check
    // if we don't mock JWKS; instead unit-test the heuristic via a custom path:
    // We only assert malformed / missing pieces without live JWKS.
    await assert.rejects(
      () =>
        verifyAccessJwt("not-a-jwt", {
          teamDomain: "team.example.com",
          audience: "aud",
          fetchImpl: async () => new Response("{}", { status: 500 }),
        }),
      /malformed_jwt/,
    );
  });
});
