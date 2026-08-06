import type { WorkerEnv } from "./env.js";
import { hmacSha256Hex } from "./crypto-util.js";
import { securityStateStub } from "./security-state-id.js";

export type DcrRegisterLog = {
  event: "dcr_register";
  outcome: "allowed" | "denied";
  reason?:
    | "missing_secret"
    | "missing_ip"
    | "do_unavailable"
    | "hmac_failed"
    | "rate_limit";
  status?: number;
};

export function logDcrRegister(entry: DcrRegisterLog): void {
  console.log(JSON.stringify(entry));
}

/**
 * OAuthProvider clientRegistrationCallback body — deny logs inside assertDcrAllowed;
 * allow log here when the gate returns null.
 */
export async function clientRegistrationCallback(
  env: WorkerEnv,
  { request }: { request: Request },
  deps: {
    assertDcrAllowed: typeof assertDcrAllowed;
    logDcrRegister: typeof logDcrRegister;
  } = { assertDcrAllowed, logDcrRegister },
): Promise<
  | { code: string; description: string; status: number }
  | undefined
> {
  const blocked = await deps.assertDcrAllowed(env, request);
  if (blocked) {
    return {
      code: "temporarily_unavailable",
      description: "DCR unavailable",
      status: blocked.status === 429 ? 429 : 503,
    };
  }
  deps.logDcrRegister({ event: "dcr_register", outcome: "allowed" });
  return;
}

/**
 * DCR fail-closed gate: requires HMAC secret, CF-Connecting-IP, and SecurityState DO.
 * Limits: 30/min global, 5/min per HMAC-hashed actor.
 */
export async function assertDcrAllowed(env: WorkerEnv, request: Request): Promise<Response | null> {
  if (!env.DCR_HMAC_SECRET || env.DCR_HMAC_SECRET.length < 16) {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "missing_secret",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "missing_ip",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  let stub: DurableObjectStub;
  try {
    stub = securityStateStub(env);
  } catch {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "do_unavailable",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  let actorHash: string;
  try {
    actorHash = await hmacSha256Hex(env.DCR_HMAC_SECRET, ip);
  } catch {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "hmac_failed",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  let res: Response;
  try {
    res = await stub.fetch("https://security-state/dcr/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actorHash }),
    });
  } catch {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "do_unavailable",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  if (res.status === 503) {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "do_unavailable",
      status: 503,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }
  if (!res.ok) {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "rate_limit",
      status: 429,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "rate_limited" },
      { status: 429 },
    );
  }

  const body = (await res.json()) as { allowed?: boolean };
  if (!body.allowed) {
    logDcrRegister({
      event: "dcr_register",
      outcome: "denied",
      reason: "rate_limit",
      status: 429,
    });
    return Response.json(
      { error: "temporarily_unavailable", error_description: "rate_limited" },
      { status: 429 },
    );
  }
  return null;
}
