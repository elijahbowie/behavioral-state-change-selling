import {
  createRequestStateCodec,
  type RequestStateCodec,
} from "@modelcontextprotocol/server";

/**
 * Official MCP requestState integrity codec (SEP-2322 / 2026-07-28).
 * Production handlers should mint/verify through this helper rather than
 * hand-rolled HMAC.
 */

const TEST_KEY = "bscs-conformance-request-state-key-32b!";

export interface DemoRequestStatePayload {
  round: number;
  tool: string;
}

export function createDemoRequestStateCodec(): RequestStateCodec<DemoRequestStatePayload> {
  if (TEST_KEY.length < 32) {
    throw new RangeError("requestState codec key must be at least 32 bytes");
  }
  return createRequestStateCodec<DemoRequestStatePayload>({
    key: TEST_KEY,
    ttlSeconds: 600,
  });
}

export async function mintDemoState(
  codec: RequestStateCodec<DemoRequestStatePayload>,
  payload: DemoRequestStatePayload,
): Promise<string> {
  return codec.mint(payload);
}

export function tamperState(state: string): string {
  return `${state}-TAMPERED`;
}
