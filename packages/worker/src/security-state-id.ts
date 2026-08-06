import type { WorkerEnv } from "./env.js";

/** Resolve the singleton SecurityState stub (no `cloudflare:` runtime import). */
export function securityStateStub(
  env: Pick<WorkerEnv, "SECURITY_STATE">,
): DurableObjectStub {
  return env.SECURITY_STATE.get(env.SECURITY_STATE.idFromName("singleton"));
}
