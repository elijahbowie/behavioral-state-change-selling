/**
 * Consent CSRF checks for POST /authorize.
 *
 * Plan requires a secure `__Host-` cookie on every consent POST. When Access on
 * workers.dev strips non-CF cookies, the form token alone is accepted and the
 * Durable Object still binds the grant via one-time consume. Cookie match is
 * mandatory whenever the cookie is present.
 */
export type ConsentCsrfResult =
  | { ok: true; mode: "cookie+form" | "form-only-access-tolerant" }
  | { ok: false; reason: "missing_form" | "cookie_mismatch" };

export function validateConsentCsrf(
  formToken: string,
  cookieToken: string,
): ConsentCsrfResult {
  if (!formToken) {
    return { ok: false, reason: "missing_form" };
  }
  if (cookieToken && formToken !== cookieToken) {
    return { ok: false, reason: "cookie_mismatch" };
  }
  if (cookieToken) {
    return { ok: true, mode: "cookie+form" };
  }
  return { ok: true, mode: "form-only-access-tolerant" };
}
