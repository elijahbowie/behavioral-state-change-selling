import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  clientRedirectResponse,
  isLoopbackRedirectHost,
} from "../src/client-redirect.js";
import { pollConsentReplayRedirect } from "../src/consent-replay.js";

describe("loopback HTML continue redirect", () => {
  it("returns 302 Location for non-loopback HTTPS callbacks", async () => {
    const res = clientRedirectResponse(
      "https://app.example/callback?code=abc&state=s",
    );
    assert.equal(res.status, 302);
    assert.equal(
      res.headers.get("Location"),
      "https://app.example/callback?code=abc&state=s",
    );
    assert.equal(await res.text(), "");
  });

  it("returns HTML continue page for 127.0.0.1 (no Location header)", async () => {
    const target = "http://127.0.0.1:8790/callback?code=xyz&state=s";
    const res = clientRedirectResponse(target);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Location"), null);
    assert.match(
      res.headers.get("content-type") ?? "",
      /text\/html/,
    );
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    assert.match(res.headers.get("referrer-policy") ?? "", /no-referrer/);
    assert.match(
      res.headers.get("content-security-policy") ?? "",
      /default-src 'none'/,
    );
    const html = await res.text();
    assert.match(html, /Authorization complete/);
    assert.match(html, /id="continue"/);
    assert.match(html, /http-equiv="refresh"/);
    assert.match(html, /127\.0\.0\.1:8790\/callback\?code=xyz&amp;state=s|127\.0\.0\.1:8790\/callback\?code=xyz&state=s/);
    assert.equal(html.includes("<script"), false);
  });

  it("treats localhost and ::1 as loopback", async () => {
    for (const url of [
      "http://localhost:3000/cb",
      "http://[::1]:8790/cb",
    ]) {
      const res = clientRedirectResponse(url);
      assert.equal(res.status, 200, url);
      const html = await res.text();
      assert.match(html, /Continue/);
    }
  });

  it("isLoopbackRedirectHost matches expected hosts", () => {
    assert.equal(isLoopbackRedirectHost("127.0.0.1"), true);
    assert.equal(isLoopbackRedirectHost("LOCALHOST"), true);
    assert.equal(isLoopbackRedirectHost("::1"), true);
    assert.equal(isLoopbackRedirectHost("[::1]"), true);
    assert.equal(isLoopbackRedirectHost("app.example"), false);
  });

  it("escapes HTML-dangerous characters in redirect URL", async () => {
    const evil = 'http://127.0.0.1/?q="><script>alert(1)</script>';
    const html = await clientRedirectResponse(evil).text();
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes("&quot;"), true);
  });
});

describe("consent replay poll", () => {
  it("returns immediately when lookup hits", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const result = await pollConsentReplayRedirect(
      async () => {
        calls += 1;
        return "http://127.0.0.1:8790/cb?code=1";
      },
      {
        attempts: 5,
        intervalMs: 10,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    assert.equal(result, "http://127.0.0.1:8790/cb?code=1");
    assert.equal(calls, 1);
    assert.deepEqual(sleeps, []);
  });

  it("polls until redirect appears (double-submit race)", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const result = await pollConsentReplayRedirect(
      async () => {
        calls += 1;
        return calls >= 4 ? "http://127.0.0.1:8790/cb?code=late" : null;
      },
      {
        attempts: 10,
        intervalMs: 7,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    assert.equal(result, "http://127.0.0.1:8790/cb?code=late");
    assert.equal(calls, 4);
    assert.deepEqual(sleeps, [7, 7, 7]);
  });

  it("returns null after exhausting attempts", async () => {
    let calls = 0;
    const result = await pollConsentReplayRedirect(async () => {
      calls += 1;
      return null;
    }, {
      attempts: 3,
      intervalMs: 1,
      sleep: async () => {},
    });
    assert.equal(result, null);
    // 1 immediate + 3 polls
    assert.equal(calls, 4);
  });
});
