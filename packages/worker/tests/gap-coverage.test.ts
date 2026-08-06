import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { webcrypto } from "node:crypto";

import { clearAccessJwksCache, verifyAccessJwt } from "../src/access.js";
import { validateConsentCsrf } from "../src/consent-csrf.js";
import { assertDcrAllowed } from "../src/dcr.js";
import { DCR_ACTOR_LIMIT, DCR_GLOBAL_LIMIT, type WorkerEnv } from "../src/env.js";
import { assertOauthKvAvailable } from "../src/oauth-kv.js";
import { bumpRateBucket } from "../src/rate-limit.js";

describe("DCR rate limits (30 global / 5 actor)", () => {
  it("allows up to limit then rejects", () => {
    let bucket = undefined as ReturnType<typeof bumpRateBucket>["bucket"] | undefined;
    for (let i = 0; i < DCR_ACTOR_LIMIT; i++) {
      const r = bumpRateBucket(bucket, 1_000, 60_000, DCR_ACTOR_LIMIT);
      assert.equal(r.allowed, true);
      bucket = r.bucket;
    }
    const blocked = bumpRateBucket(bucket, 1_000, 60_000, DCR_ACTOR_LIMIT);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.bucket.count, DCR_ACTOR_LIMIT);
  });

  it("resets after window elapses", () => {
    let bucket = { windowStart: 0, count: DCR_GLOBAL_LIMIT };
    const r = bumpRateBucket(bucket, 60_000, 60_000, DCR_GLOBAL_LIMIT);
    assert.equal(r.allowed, true);
    assert.equal(r.bucket.count, 1);
    assert.equal(r.bucket.windowStart, 60_000);
  });

  it("assertDcrAllowed returns 429 when DO reports rate limit", async () => {
    const env: WorkerEnv = {
      OAUTH_KV: {} as KVNamespace,
      SECURITY_STATE: {
        idFromName: () => ({}),
        get: () => ({
          fetch: async () =>
            Response.json({ allowed: false, reason: "actor_rate" }, { status: 429 }),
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
    };
    const res = await assertDcrAllowed(
      env,
      new Request("https://mcp.example.com/register", {
        headers: { "cf-connecting-ip": "1.2.3.4" },
      }),
    );
    assert.ok(res);
    assert.equal(res.status, 429);
  });
});

describe("OAuth KV fail-closed", () => {
  it("fails closed when OAUTH_KV binding is missing", () => {
    const res = assertOauthKvAvailable({
      OAUTH_KV: undefined as unknown as KVNamespace,
    });
    assert.ok(res);
    assert.equal(res.status, 503);
  });

  it("fails closed when OAUTH_KV lacks get/put", () => {
    const res = assertOauthKvAvailable({
      OAUTH_KV: {} as KVNamespace,
    });
    assert.ok(res);
    assert.equal(res.status, 503);
  });

  it("passes when KV has get and put", () => {
    const res = assertOauthKvAvailable({
      OAUTH_KV: {
        get: async () => null,
        put: async () => undefined,
      } as unknown as KVNamespace,
    });
    assert.equal(res, null);
  });
});

describe("consent CSRF", () => {
  it("rejects missing form token", () => {
    assert.deepEqual(validateConsentCsrf("", "cookie"), {
      ok: false,
      reason: "missing_form",
    });
  });

  it("rejects cookie/form mismatch", () => {
    assert.deepEqual(validateConsentCsrf("a", "b"), {
      ok: false,
      reason: "cookie_mismatch",
    });
  });

  it("accepts matching cookie+form", () => {
    assert.deepEqual(validateConsentCsrf("tok", "tok"), {
      ok: true,
      mode: "cookie+form",
    });
  });

  it("tolerates Access-stripped cookie when form token present", () => {
    assert.deepEqual(validateConsentCsrf("tok", ""), {
      ok: true,
      mode: "form-only-access-tolerant",
    });
  });
});

describe("Access JWT negative matrix", () => {
  async function rsaPair() {
    return webcrypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );
  }

  function b64url(bytes: ArrayBuffer | Uint8Array): string {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = "";
    for (const b of u8) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  async function signJwt(
    privateKey: CryptoKey,
    publicJwk: JsonWebKey,
    payload: Record<string, unknown>,
  ): Promise<string> {
    const header = { alg: "RS256", typ: "JWT", kid: "test-1" };
    const h = b64url(new TextEncoder().encode(JSON.stringify(header)));
    const p = b64url(new TextEncoder().encode(JSON.stringify(payload)));
    const data = new TextEncoder().encode(`${h}.${p}`);
    const sig = await webcrypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      privateKey,
      data,
    );
    void publicJwk;
    return `${h}.${p}.${b64url(sig)}`;
  }

  it("rejects issuer/audience/expired/service-token/bad-signature", async () => {
    clearAccessJwksCache();
    const { privateKey, publicKey } = await rsaPair();
    const publicJwk = await webcrypto.subtle.exportKey("jwk", publicKey);
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";
    publicJwk.kid = "test-1";

    const fetchImpl: typeof fetch = async () =>
      Response.json({ keys: [publicJwk] });

    const base = {
      teamDomain: "team.example.com",
      audience: "expected-aud",
      fetchImpl,
      nowSeconds: () => 1_700_000_000,
    };

    const goodPayload = {
      iss: "https://team.example.com",
      aud: "expected-aud",
      sub: "user-1",
      email: "u@example.com",
      exp: 1_700_000_600,
      identity_nonce: "n1",
    };

    const good = await signJwt(privateKey, publicJwk, goodPayload);
    const identity = await verifyAccessJwt(good, base);
    assert.equal(identity.userId, "user-1");
    assert.equal(identity.email, "u@example.com");

    clearAccessJwksCache();
    await assert.rejects(
      async () =>
        verifyAccessJwt(
          await signJwt(privateKey, publicJwk, {
            ...goodPayload,
            iss: "https://evil.example.com",
          }),
          base,
        ),
      /issuer_mismatch/,
    );

    clearAccessJwksCache();
    await assert.rejects(
      async () =>
        verifyAccessJwt(
          await signJwt(privateKey, publicJwk, {
            ...goodPayload,
            aud: "wrong-aud",
          }),
          base,
        ),
      /audience_mismatch/,
    );

    clearAccessJwksCache();
    await assert.rejects(
      async () =>
        verifyAccessJwt(
          await signJwt(privateKey, publicJwk, {
            ...goodPayload,
            exp: 1_699_999_000,
          }),
          base,
        ),
      /expired/,
    );

    clearAccessJwksCache();
    await assert.rejects(
      async () =>
        verifyAccessJwt(
          await signJwt(privateKey, publicJwk, {
            iss: goodPayload.iss,
            aud: goodPayload.aud,
            sub: "svc",
            common_name: "service-token",
            exp: goodPayload.exp,
          }),
          base,
        ),
      /service_token_rejected/,
    );

    clearAccessJwksCache();
    const tampered = good.replace(/\.[^.]+$/, ".AAAA");
    await assert.rejects(() => verifyAccessJwt(tampered, base), /signature_invalid/);
  });
});
