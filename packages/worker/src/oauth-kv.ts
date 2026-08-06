import type { WorkerEnv } from "./env.js";

/**
 * Fail-closed check for the OAuth KV binding before consent redirect storage.
 * Provider-owned OAuth records also require this binding at deploy time.
 */
export function assertOauthKvAvailable(
  env: Pick<WorkerEnv, "OAUTH_KV">,
): Response | null {
  if (
    env.OAUTH_KV === undefined ||
    env.OAUTH_KV === null ||
    typeof env.OAUTH_KV.get !== "function" ||
    typeof env.OAUTH_KV.put !== "function"
  ) {
    return new Response("OAuth storage unavailable", { status: 503 });
  }
  return null;
}
