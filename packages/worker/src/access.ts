/**
 * Cloudflare Access JWT verification against team JWKS.
 * userId is always the Access `sub` claim — never email.
 */

export type AccessIdentity = {
  userId: string;
  email?: string;
  commonName?: string;
};

export type AccessVerifyOptions = {
  teamDomain: string;
  audience: string;
  /** Optional fetch override for tests. */
  fetchImpl?: typeof fetch;
  /** Optional clock for tests. */
  nowSeconds?: () => number;
};

type Jwks = { keys: JsonWebKey[] };

const jwksCache = new Map<string, { keys: CryptoKey[]; fetchedAt: number }>();

function b64urlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJwtPart(part: string): unknown {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

async function loadJwks(
  teamDomain: string,
  fetchImpl: typeof fetch,
): Promise<CryptoKey[]> {
  const cached = jwksCache.get(teamDomain);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 60 * 60 * 1000) {
    return cached.keys;
  }

  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error("jwks_fetch_failed");
  }
  const body = (await res.json()) as Jwks;
  const keys: CryptoKey[] = [];
  for (const jwk of body.keys ?? []) {
    if (jwk.kty !== "RSA" && jwk.kty !== "OKP") continue;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      jwk.kty === "RSA"
        ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
        : { name: "Ed25519" },
      false,
      ["verify"],
    );
    keys.push(key);
  }
  jwksCache.set(teamDomain, { keys, fetchedAt: now });
  return keys;
}

export function clearAccessJwksCache(): void {
  jwksCache.clear();
}

/**
 * Verify CF Access JWT from `Cf-Access-Jwt-Assertion` (or Authorization Bearer).
 * Rejects service tokens (common_name without identity email path still ok if sub present;
 * service tokens are detected via `common_name` + missing identity-type app claims /
 * `type`/`identity_nonce` heuristics — we require `sub` and reject when `common_name`
 * is set AND `email` is absent AND `identity_nonce` is absent).
 */
export async function verifyAccessJwt(
  token: string,
  options: AccessVerifyOptions,
): Promise<AccessIdentity> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("malformed_jwt");
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];
  const header = decodeJwtPart(headerB64) as { alg?: string; kid?: string };
  const payload = decodeJwtPart(payloadB64) as Record<string, unknown>;

  const issuer = `https://${options.teamDomain}`;
  if (payload.iss !== issuer) {
    throw new Error("issuer_mismatch");
  }

  const aud = payload.aud;
  const audOk = Array.isArray(aud)
    ? aud.includes(options.audience)
    : aud === options.audience;
  if (!audOk) {
    throw new Error("audience_mismatch");
  }

  const now = options.nowSeconds?.() ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp < now) {
    throw new Error("expired");
  }
  if (typeof payload.nbf === "number" && payload.nbf > now + 60) {
    throw new Error("nbf");
  }

  // Reject Cloudflare Access service tokens: they carry common_name and lack
  // an end-user identity nonce / email pairing used by app login.
  const isServiceToken =
    typeof payload.common_name === "string" &&
    payload.identity_nonce === undefined &&
    (payload.email === undefined || payload.email === null);
  if (isServiceToken) {
    throw new Error("service_token_rejected");
  }

  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new Error("missing_sub");
  }

  const keys = await loadJwks(options.teamDomain, fetchImpl);
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = b64urlToBytes(signatureB64);

  let verified = false;
  for (const key of keys) {
    const alg = header.alg === "EdDSA" ? "Ed25519" : "RSASSA-PKCS1-v1_5";
    try {
      // Algorithm must match key; skip incompatible.
      const ok = await crypto.subtle.verify(
        alg === "Ed25519" ? "Ed25519" : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        key,
        signature,
        data,
      );
      if (ok) {
        verified = true;
        break;
      }
    } catch {
      // try next key
    }
  }
  if (!verified) {
    throw new Error("signature_invalid");
  }

  const identity: AccessIdentity = { userId: payload.sub };
  if (typeof payload.email === "string") {
    identity.email = payload.email;
  }
  if (typeof payload.common_name === "string") {
    identity.commonName = payload.common_name;
  }
  return identity;
}

export function extractAccessToken(request: Request): string | null {
  const assertion = request.headers.get("cf-access-jwt-assertion");
  if (assertion) return assertion;
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  // workers.dev path apps occasionally omit the assertion header while still
  // forwarding the Access session cookie; the cookie value is the app JWT.
  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const idx = part.indexOf("=");
      if (idx < 0) continue;
      const key = part.slice(0, idx).trim();
      if (key === "CF_Authorization") {
        const value = part.slice(idx + 1).trim();
        if (value) return value;
      }
    }
  }
  return null;
}

export async function requireAccessIdentity(
  request: Request,
  options: AccessVerifyOptions,
): Promise<AccessIdentity> {
  const token = extractAccessToken(request);
  if (!token) {
    throw new Error("missing_access_token");
  }
  return verifyAccessJwt(token, options);
}
