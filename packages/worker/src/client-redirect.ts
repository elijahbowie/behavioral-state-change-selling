import { clearHostConsentCookie } from "./crypto-util.js";

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Prefer 302 for normal clients. For loopback (127.0.0.1 / localhost / ::1),
 * some browsers drop or ignore Location after an HTTPS Access/consent POST;
 * return a no-script HTML continue page with meta refresh + link instead.
 */
export function clientRedirectResponse(redirectTo: string): Response {
  let parsed: URL;
  try {
    parsed = new URL(redirectTo);
  } catch {
    return Response.redirect(redirectTo, 302);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === "127.0.0.1" ||
    host === "localhost" ||
    host === "[::1]" ||
    host === "::1";

  const headers = new Headers({
    "set-cookie": clearHostConsentCookie(),
    "cache-control": "no-store",
  });

  if (!isLoopback) {
    headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers });
  }

  const href = escapeHtmlAttr(redirectTo);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="refresh" content="0;url=${href}">
  <title>Return to application</title>
  <style>body{font-family:system-ui;max-width:28rem;margin:3rem auto;padding:1rem}a:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}</style>
</head>
<body>
  <h1>Authorization complete</h1>
  <p>Return to the application to finish sign-in.</p>
  <p><a href="${href}" id="continue">Continue</a></p>
</body>
</html>`;
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("referrer-policy", "no-referrer");
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  );
  return new Response(html, { status: 200, headers });
}

export function isLoopbackRedirectHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "127.0.0.1" ||
    host === "localhost" ||
    host === "[::1]" ||
    host === "::1"
  );
}
