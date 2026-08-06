/**
 * Unrouted deny-all baseline Worker for staged hostname claim.
 * Exports the same SecurityState Durable Object class as the application
 * so the first deploy can apply declarative SQLite migrations safely.
 */
import { SecurityState } from "./security-state.js";

export { SecurityState };

export default {
  fetch(): Response {
    return new Response("Forbidden", { status: 403 });
  },
};
