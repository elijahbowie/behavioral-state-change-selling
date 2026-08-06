/** HTML escaping and consent page rendering (no-script, keyboard accessible). */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type ConsentPageModel = {
  clientName: string;
  redirectHost: string;
  scope: string;
  csrfToken: string;
  oauthQuery: string;
};

/**
 * Consent UI: escaped client name, redirect host, exact permission, Approve/Deny.
 * no-script, keyboard accessible, focus-visible, no-store, no-referrer, restrictive CSP.
 */
export function renderConsentPage(model: ConsentPageModel): string {
  const clientName = escapeHtml(model.clientName);
  const redirectHost = escapeHtml(model.redirectHost);
  const scope = escapeHtml(model.scope);
  const csrf = escapeHtml(model.csrfToken);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Authorize BSCS</title>
  <style>
    :root { color-scheme: light; --fg: #111; --bg: #f7f5f1; --accent: #1a4d3e; --border: #c8c2b6; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Source Sans 3", "Segoe UI", sans-serif; background: var(--bg); color: var(--fg); }
    main { max-width: 28rem; margin: 3rem auto; padding: 1.5rem; }
    h1 { font-size: 1.35rem; font-weight: 650; margin: 0 0 1rem; }
    dl { margin: 0 0 1.5rem; }
    dt { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.04em; color: #555; margin-top: 0.75rem; }
    dd { margin: 0.2rem 0 0; font-size: 1rem; word-break: break-word; }
    form { display: flex; gap: 0.75rem; flex-wrap: wrap; }
    button {
      font: inherit; padding: 0.65rem 1.1rem; border-radius: 0.35rem; border: 1px solid var(--border);
      cursor: pointer; background: #fff; color: var(--fg);
    }
    button[value="approve"] { background: var(--accent); color: #fff; border-color: var(--accent); }
    button:focus-visible { outline: 3px solid #0b57d0; outline-offset: 2px; }
    button:hover { filter: brightness(0.97); }
    p.note { font-size: 0.85rem; color: #444; margin-top: 1.25rem; }
  </style>
</head>
<body>
  <main>
    <h1>Authorize access</h1>
    <dl>
      <dt>Client</dt>
      <dd>${clientName}</dd>
      <dt>Redirect host</dt>
      <dd>${redirectHost}</dd>
      <dt>Permission</dt>
      <dd><code>${scope}</code></dd>
    </dl>
    <form method="post" action="/authorize">
      <input type="hidden" name="csrf" value="${csrf}">
      <input type="hidden" name="oauth_query" value="${escapeHtml(model.oauthQuery)}">
      <button type="submit" name="decision" value="approve" autofocus>Approve</button>
      <button type="submit" name="decision" value="deny">Deny</button>
    </form>
    <p class="note">No scripts run on this page. Use Tab to move between Approve and Deny.</p>
  </main>
</body>
</html>`;
}

export function consentSecurityHeaders(): HeadersInit {
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-security-policy":
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  };
}
