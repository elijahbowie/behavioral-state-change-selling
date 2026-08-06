import {
  CONSENT_COOKIE_NAME,
  CONSENT_TTL_MS,
} from "./env.js";

export function parseCookies(header: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) map.set(key, value);
  }
  return map;
}

export function buildHostConsentCookie(token: string, maxAgeSeconds: number): string {
  // __Host- requires Secure, Path=/, no Domain.
  // SameSite=Lax (not Strict): Access OTP completes via a cross-site redirect from
  // *.cloudflareaccess.com → workers.dev. Strict cookies set on that landing response
  // are often omitted on the immediate same-origin consent POST in Chromium; Lax still
  // blocks cross-site POSTs (CSRF) while allowing the Approve submit after Access.
  return `${CONSENT_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function clearHostConsentCookie(): string {
  return `${CONSENT_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function consentMaxAgeSeconds(): number {
  return Math.floor(CONSENT_TTL_MS / 1000);
}

/**
 * Consent CSRF companion: require a same-origin browser POST.
 *
 * Prefer `Origin` when present. If Access (or another edge) omits `Origin` on an
 * otherwise same-origin navigational form POST, accept only when Sec-Fetch-*
 * attest same-origin document navigation to our public host.
 */
export function isSameOriginPost(request: Request, publicOrigin: string): boolean {
  let expected: URL;
  try {
    expected = new URL(publicOrigin);
  } catch {
    return false;
  }

  const origin = request.headers.get("origin");
  // Browsers may send `Origin: null` (opaque); treat like missing and use Sec-Fetch.
  if (origin && origin !== "null") {
    try {
      if (new URL(origin).origin === expected.origin) return true;
    } catch {
      return false;
    }
    // Mismatched Origin: do not fall through.
    return false;
  }

  const site = request.headers.get("sec-fetch-site");
  const mode = request.headers.get("sec-fetch-mode");
  const dest = request.headers.get("sec-fetch-dest");
  const host = request.headers.get("host");
  return (
    site === "same-origin" &&
    mode === "navigate" &&
    dest === "document" &&
    host !== null &&
    host.toLowerCase() === expected.host.toLowerCase()
  );
}
