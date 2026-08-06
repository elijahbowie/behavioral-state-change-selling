import type { WorkerEnv } from "./env.js";
import { hmacSha256Hex } from "./crypto-util.js";
import { securityStateStub } from "./security-state-id.js";

/**
 * DCR fail-closed gate: requires HMAC secret, CF-Connecting-IP, and SecurityState DO.
 * Limits: 30/min global, 5/min per HMAC-hashed actor.
 */
export async function assertDcrAllowed(env: WorkerEnv, request: Request): Promise<Response | null> {
  if (!env.DCR_HMAC_SECRET || env.DCR_HMAC_SECRET.length < 16) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  let stub: DurableObjectStub;
  try {
    stub = securityStateStub(env);
  } catch {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  let actorHash: string;
  try {
    actorHash = await hmacSha256Hex(env.DCR_HMAC_SECRET, ip);
  } catch {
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
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }

  if (res.status === 503) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "DCR unavailable" },
      { status: 503 },
    );
  }
  if (!res.ok) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "rate_limited" },
      { status: 429 },
    );
  }

  const body = (await res.json()) as { allowed?: boolean };
  if (!body.allowed) {
    return Response.json(
      { error: "temporarily_unavailable", error_description: "rate_limited" },
      { status: 429 },
    );
  }
  return null;
}
