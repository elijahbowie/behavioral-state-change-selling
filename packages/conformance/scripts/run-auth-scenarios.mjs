#!/usr/bin/env node
/**
 * Run the two official authorization-server scenarios separately from server suites.
 *
 * The official CLI must run both scenarios in one process so
 * `authorization-code-grant` can read metadata details produced by
 * `authorization-server-metadata-endpoint` (shared in-process map).
 *
 * The official suite prints the authorize URL but does not open a browser.
 * This wrapper tees output, highlights that URL, and opens it (macOS `open`
 * / Linux `xdg-open`) so Access OTP + consent can complete.
 *
 * Env:
 *   BSCS_AUTH_ISSUER_URL   — authorization server issuer URL (required)
 *   BSCS_AUTH_CLIENT_ID    — registered OAuth client id (required for code grant)
 *   BSCS_AUTH_CLIENT_SECRET — optional (public/PKCE clients omit)
 *   BSCS_AUTH_SETTINGS_FILE — optional JSON settings file (alternative to flags)
 *   BSCS_AUTH_CALLBACK_PORT — local callback port (default 8790); must match DCR redirect_uris
 *   BSCS_AUTH_RESOURCE_URL  — RFC 8707 resource to append if suite omits it (default: <issuer>/mcp)
 *   BSCS_AUTH_NO_OPEN=1     — print URL only; do not launch a browser
 *   BSCS_CONFORMANCE_ALLOW_SKIP=1 — soft-skip when unset
 */

import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const require = createRequire(join(pkgRoot, "package.json"));

const AUTHORIZE_URL_RE = /https?:\/\/\S*\/authorize\?\S+/i;

/**
 * Official suite omits RFC 8707 `resource` and often `scope`. Staging defaults
 * both server-side; still append them to the opened URL so Access + consent see
 * the same query the Worker will use.
 */
function withAuthDefaults(authorizeUrl, resourceUrl) {
  try {
    const url = new URL(authorizeUrl);
    if (resourceUrl && !url.searchParams.has("resource")) {
      url.searchParams.set("resource", resourceUrl);
    }
    const scope = url.searchParams.get("scope");
    if (!scope || !scope.trim()) {
      url.searchParams.set("scope", "bscs:use");
    }
    return url.toString();
  } catch {
    return authorizeUrl;
  }
}

function resolveConformanceBin() {
  try {
    const pkgJson = require.resolve(
      "@modelcontextprotocol/conformance/package.json",
    );
    return join(dirname(pkgJson), "dist", "index.js");
  } catch {
    return null;
  }
}

function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", (err) => {
      reject(
        new Error(
          `Callback port ${port} is not free (${err.code ?? err.message}). Free it or set BSCS_AUTH_CALLBACK_PORT.`,
        ),
      );
    });
    server.listen(port, "127.0.0.1", () => {
      server.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve();
      });
    });
  });
}

function openUrl(url) {
  if (process.env.BSCS_AUTH_NO_OPEN === "1") {
    console.error("BSCS_AUTH_NO_OPEN=1 — not launching a browser.");
    return;
  }
  const cmd =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "cmd"
        : "xdg-open";
  const args =
    process.platform === "win32" ? ["/c", "start", "", url] : [url];
  const child = spawn(cmd, args, {
    stdio: "ignore",
    detached: true,
  });
  child.unref();
  child.on("error", (err) => {
    console.error(`Could not auto-open browser (${err.message}). Open the URL manually.`);
  });
  console.error(`Opened browser: ${url}`);
}

function highlightAuthorizeUrl(url) {
  const bar = "=".repeat(72);
  console.error("");
  console.error(bar);
  console.error("AUTHORIZE URL — complete Access login (OTP) then consent Approve:");
  console.error(url);
  console.error(`Callback expected at http://127.0.0.1:${process.env.BSCS_AUTH_CALLBACK_PORT || "8790"}/callback`);
  console.error(bar);
  console.error("");
}

function attachAuthorizeUrlWatcher(stream, onUrl) {
  let buf = "";
  stream.on("data", (chunk) => {
    const text = chunk.toString("utf8");
    process.stdout.write(text);
    buf += text;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const match = line.match(AUTHORIZE_URL_RE);
      if (match) onUrl(match[0]);
    }
  });
}

function run(bin, args, resourceUrl) {
  return new Promise((resolve) => {
    let opened = false;
    const child = spawn(process.execPath, [bin, ...args], {
      stdio: ["inherit", "pipe", "pipe"],
      env: process.env,
    });

    const onAuthorizeUrl = (rawUrl) => {
      if (opened) return;
      opened = true;
      const url = withAuthDefaults(rawUrl, resourceUrl);
      highlightAuthorizeUrl(url);
      // Brief delay so the suite's callback listener is up before Access redirects
      // back (common when the operator already has an Access session).
      setTimeout(() => openUrl(url), 400);
    };

    attachAuthorizeUrlWatcher(child.stdout, onAuthorizeUrl);
    // Official suite logs the URL on stdout; still tee stderr and watch it.
    let errBuf = "";
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      process.stderr.write(text);
      errBuf += text;
      const lines = errBuf.split(/\r?\n/);
      errBuf = lines.pop() ?? "";
      for (const line of lines) {
        const match = line.match(AUTHORIZE_URL_RE);
        if (match) onAuthorizeUrl(match[0]);
      }
    });

    child.on("exit", (code, signal) => {
      resolve(signal ? 1 : code ?? 1);
    });
  });
}

async function main() {
  const bin = resolveConformanceBin();
  if (!bin) {
    console.error("FATAL: @modelcontextprotocol/conformance not installed.");
    process.exit(1);
  }

  const settingsFile = process.env.BSCS_AUTH_SETTINGS_FILE;
  const issuer = process.env.BSCS_AUTH_ISSUER_URL;
  const clientId = process.env.BSCS_AUTH_CLIENT_ID;
  const clientSecret = process.env.BSCS_AUTH_CLIENT_SECRET;
  const port = process.env.BSCS_AUTH_CALLBACK_PORT || "8790";
  const allowSkip = process.env.BSCS_CONFORMANCE_ALLOW_SKIP === "1";
  const resourceUrl =
    process.env.BSCS_AUTH_RESOURCE_URL ||
    (issuer ? `${issuer.replace(/\/$/, "")}/mcp` : undefined);

  if (!settingsFile && !issuer) {
    const msg =
      "Set BSCS_AUTH_SETTINGS_FILE or BSCS_AUTH_ISSUER_URL (+ BSCS_AUTH_CLIENT_ID) to run authorization scenarios separately from server suites.";
    if (allowSkip) {
      console.warn(`SKIP (soft gate): ${msg}`);
      process.exit(0);
    }
    console.error(msg);
    process.exit(1);
  }

  await assertPortFree(Number(port));

  console.log(
    "Running authorization-server scenarios in one process (metadata → code grant; shared details map).",
  );
  console.log(
    `authorization-code-grant will print an authorize URL, open it in your browser (unless BSCS_AUTH_NO_OPEN=1), and wait up to 5 minutes on 127.0.0.1:${port}/callback for Access OTP + consent.`,
  );
  if (clientId) {
    console.log(`Using client_id=${clientId} (redirect_uri=http://127.0.0.1:${port}/callback).`);
  }
  if (resourceUrl) {
    console.log(`Will open authorize URL with resource=${resourceUrl} and scope=bscs:use if the suite omits them.`);
  }

  const args = ["authorization"];
  if (settingsFile) {
    args.push("--file", settingsFile);
  } else {
    args.push("--url", issuer);
    if (clientId) args.push("--client-id", clientId);
    if (clientSecret) args.push("--client-secret", clientSecret);
  }
  args.push("--port", port);
  args.push("--output-dir", join(pkgRoot, "results", "authorization"));

  const code = await run(bin, args, resourceUrl);
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
