import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Pure-logic stand-in for SecurityState consent consume paths.
 * Mirrors packages/worker/src/security-state.ts #handleConsentConsume rules.
 */
type ConsentRow = {
  token_hash: string;
  user_id: string;
  oauth_state: string;
  expires_at: number;
  consumed: number;
  redirect_to: string | null;
};

function consumeConsentRow(
  row: ConsentRow | undefined,
  body: { tokenHash: string; userId: string; oauthState: string; now: number },
):
  | { ok: true }
  | { ok: false; reason: "unknown" | "replay" | "expired" | "mismatch"; redirectTo?: string } {
  if (!row) return { ok: false, reason: "unknown" };
  if (row.consumed !== 0) {
    return {
      ok: false,
      reason: "replay",
      ...(row.redirect_to ? { redirectTo: row.redirect_to } : {}),
    };
  }
  if (row.expires_at < body.now) return { ok: false, reason: "expired" };
  if (row.user_id !== body.userId || row.oauth_state !== body.oauthState) {
    return { ok: false, reason: "mismatch" };
  }
  return { ok: true };
}

describe("consent DO consume paths", () => {
  const base: ConsentRow = {
    token_hash: "h1",
    user_id: "u1",
    oauth_state: "s1",
    expires_at: 2_000,
    consumed: 0,
    redirect_to: null,
  };

  it("rejects unknown token", () => {
    assert.deepEqual(
      consumeConsentRow(undefined, {
        tokenHash: "h1",
        userId: "u1",
        oauthState: "s1",
        now: 1_000,
      }),
      { ok: false, reason: "unknown" },
    );
  });

  it("rejects replay and surfaces redirect", () => {
    assert.deepEqual(
      consumeConsentRow(
        { ...base, consumed: 1, redirect_to: "https://cb/x" },
        { tokenHash: "h1", userId: "u1", oauthState: "s1", now: 1_000 },
      ),
      { ok: false, reason: "replay", redirectTo: "https://cb/x" },
    );
  });

  it("rejects expired", () => {
    assert.deepEqual(
      consumeConsentRow(base, {
        tokenHash: "h1",
        userId: "u1",
        oauthState: "s1",
        now: 3_000,
      }),
      { ok: false, reason: "expired" },
    );
  });

  it("rejects identity/state mismatch", () => {
    assert.deepEqual(
      consumeConsentRow(base, {
        tokenHash: "h1",
        userId: "other",
        oauthState: "s1",
        now: 1_000,
      }),
      { ok: false, reason: "mismatch" },
    );
  });

  it("accepts valid first consume", () => {
    assert.deepEqual(
      consumeConsentRow(base, {
        tokenHash: "h1",
        userId: "u1",
        oauthState: "s1",
        now: 1_000,
      }),
      { ok: true },
    );
  });
});
