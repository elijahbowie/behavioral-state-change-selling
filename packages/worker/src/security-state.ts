import { DurableObject } from "cloudflare:workers";

import {
  CONSENT_TTL_MS,
  DCR_ACTOR_LIMIT,
  DCR_GLOBAL_LIMIT,
  type WorkerEnv,
} from "./env.js";
import { bumpRateBucket } from "./rate-limit.js";

type ConsentRecord = {
  token_hash: string;
  user_id: string;
  oauth_state: string;
  expires_at: number;
  consumed: number;
  redirect_to: string | null;
};

/**
 * Singleton SQLite Durable Object for DCR rate counters and consent anti-replay.
 * Does NOT store OAuth provider clients/grants/codes/tokens (those live in OAUTH_KV).
 */
export class SecurityState extends DurableObject<WorkerEnv> {
  #ready: Promise<void>;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    this.#ready = this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS rate_buckets (
          key TEXT PRIMARY KEY NOT NULL,
          window_start INTEGER NOT NULL,
          count INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS consent_tokens (
          token_hash TEXT PRIMARY KEY NOT NULL,
          user_id TEXT NOT NULL,
          oauth_state TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          consumed INTEGER NOT NULL DEFAULT 0,
          redirect_to TEXT
        );
      `);
      try {
        this.ctx.storage.sql.exec(
          `ALTER TABLE consent_tokens ADD COLUMN redirect_to TEXT`,
        );
      } catch {
        // Column already present on newer schemas.
      }
    });
  }

  override async fetch(request: Request): Promise<Response> {
    await this.#ready;
    const url = new URL(request.url);

    try {
      switch (url.pathname) {
        case "/dcr/check":
          return this.#handleDcrCheck(request);
        case "/consent/issue":
          return this.#handleConsentIssue(request);
        case "/consent/consume":
          return this.#handleConsentConsume(request);
        case "/consent/remember":
          return this.#handleConsentRemember(request);
        case "/consent/redirect":
          return this.#handleConsentRedirect(request);
        case "/consent/cleanup":
          return this.#handleConsentCleanup();
        default:
          return Response.json({ error: "not_found" }, { status: 404 });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "internal";
      return Response.json({ error: "do_fault", detail: message }, { status: 503 });
    }
  }

  async #handleDcrCheck(request: Request): Promise<Response> {
    const body = (await request.json()) as { actorHash?: string; now?: number };
    if (!body.actorHash || typeof body.actorHash !== "string") {
      return Response.json({ error: "invalid_actor" }, { status: 400 });
    }
    const now = body.now ?? Date.now();
    const windowMs = 60_000;

    const globalOk = this.#bumpRate("global", now, windowMs, DCR_GLOBAL_LIMIT);
    if (!globalOk) {
      return Response.json({ allowed: false, reason: "global_rate" }, { status: 429 });
    }
    const actorOk = this.#bumpRate(`actor:${body.actorHash}`, now, windowMs, DCR_ACTOR_LIMIT);
    if (!actorOk) {
      return Response.json({ allowed: false, reason: "actor_rate" }, { status: 429 });
    }
    return Response.json({ allowed: true });
  }

  #bumpRate(key: string, now: number, windowMs: number, limit: number): boolean {
    const row = this.ctx.storage.sql
      .exec<{ key: string; window_start: number; count: number }>(
        `SELECT key, window_start, count FROM rate_buckets WHERE key = ?`,
        key,
      )
      .toArray()[0] as { window_start: number; count: number } | undefined;

    const result = bumpRateBucket(
      row
        ? { windowStart: row.window_start, count: row.count }
        : undefined,
      now,
      windowMs,
      limit,
    );
    if (result.allowed) {
      this.ctx.storage.sql.exec(
        `INSERT INTO rate_buckets (key, window_start, count) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = excluded.count`,
        key,
        result.bucket.windowStart,
        result.bucket.count,
      );
    }
    return result.allowed;
  }

  async #handleConsentIssue(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      tokenHash?: string;
      userId?: string;
      oauthState?: string;
      now?: number;
    };
    if (!body.tokenHash || !body.userId || !body.oauthState) {
      return Response.json({ error: "invalid_consent" }, { status: 400 });
    }
    const now = body.now ?? Date.now();
    const expiresAt = now + CONSENT_TTL_MS;
    this.ctx.storage.sql.exec(
      `INSERT INTO consent_tokens (token_hash, user_id, oauth_state, expires_at, consumed)
       VALUES (?, ?, ?, ?, 0)
       ON CONFLICT(token_hash) DO UPDATE SET
         user_id = excluded.user_id,
         oauth_state = excluded.oauth_state,
         expires_at = excluded.expires_at,
         consumed = 0`,
      body.tokenHash,
      body.userId,
      body.oauthState,
      expiresAt,
    );
    return Response.json({ ok: true, expiresAt });
  }

  async #handleConsentConsume(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      tokenHash?: string;
      userId?: string;
      oauthState?: string;
      now?: number;
    };
    if (!body.tokenHash || !body.userId || !body.oauthState) {
      return Response.json({ error: "invalid_consent" }, { status: 400 });
    }
    const now = body.now ?? Date.now();

    // Atomic one-time consumption under DO single-concurrency.
    const row = this.ctx.storage.sql
      .exec<ConsentRecord>(
        `SELECT token_hash, user_id, oauth_state, expires_at, consumed, redirect_to
         FROM consent_tokens WHERE token_hash = ?`,
        body.tokenHash,
      )
      .toArray()[0];

    if (!row) {
      return Response.json({ ok: false, reason: "unknown" }, { status: 400 });
    }
    if (row.consumed !== 0) {
      return Response.json(
        {
          ok: false,
          reason: "replay",
          redirectTo: row.redirect_to || undefined,
        },
        { status: 400 },
      );
    }
    if (row.expires_at < now) {
      return Response.json({ ok: false, reason: "expired" }, { status: 400 });
    }
    if (row.user_id !== body.userId || row.oauth_state !== body.oauthState) {
      return Response.json({ ok: false, reason: "mismatch" }, { status: 400 });
    }

    this.ctx.storage.sql.exec(
      `UPDATE consent_tokens SET consumed = 1 WHERE token_hash = ? AND consumed = 0`,
      body.tokenHash,
    );
    const updated = this.ctx.storage.sql
      .exec<{ consumed: number }>(
        `SELECT consumed FROM consent_tokens WHERE token_hash = ?`,
        body.tokenHash,
      )
      .toArray()[0];
    if (!updated || updated.consumed !== 1) {
      return Response.json({ ok: false, reason: "race" }, { status: 409 });
    }
    return Response.json({ ok: true });
  }

  async #handleConsentRemember(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      tokenHash?: string;
      userId?: string;
      redirectTo?: string;
    };
    if (!body.tokenHash || !body.userId || !body.redirectTo) {
      return Response.json({ error: "invalid_consent" }, { status: 400 });
    }
    this.ctx.storage.sql.exec(
      `UPDATE consent_tokens SET redirect_to = ?
       WHERE token_hash = ? AND user_id = ? AND consumed = 1`,
      body.redirectTo,
      body.tokenHash,
      body.userId,
    );
    return Response.json({ ok: true });
  }

  async #handleConsentRedirect(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      tokenHash?: string;
      userId?: string;
      oauthState?: string;
    };
    if (!body.tokenHash || !body.userId || !body.oauthState) {
      return Response.json({ error: "invalid_consent" }, { status: 400 });
    }
    const row = this.ctx.storage.sql
      .exec<ConsentRecord>(
        `SELECT token_hash, user_id, oauth_state, expires_at, consumed, redirect_to
         FROM consent_tokens WHERE token_hash = ?`,
        body.tokenHash,
      )
      .toArray()[0];
    if (
      !row ||
      row.user_id !== body.userId ||
      row.oauth_state !== body.oauthState ||
      !row.redirect_to
    ) {
      return Response.json({ ok: false }, { status: 404 });
    }
    return Response.json({ ok: true, redirectTo: row.redirect_to });
  }

  async #handleConsentCleanup(): Promise<Response> {
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `DELETE FROM consent_tokens WHERE expires_at < ? OR consumed = 1`,
      now,
    );
    return Response.json({ ok: true });
  }
}

export { securityStateStub } from "./security-state-id.js";