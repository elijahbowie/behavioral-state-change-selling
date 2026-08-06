import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCESS_TOKEN_TTL_SECONDS,
  BSCS_SCOPE,
  CLIENT_REGISTRATION_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from "../src/env.js";

describe("OAuth policy constants", () => {
  it("uses exact scope bscs:use and documented TTLs", () => {
    assert.equal(BSCS_SCOPE, "bscs:use");
    assert.equal(ACCESS_TOKEN_TTL_SECONDS, 3600);
    assert.equal(REFRESH_TOKEN_TTL_SECONDS, 60 * 60 * 24 * 30);
    assert.equal(CLIENT_REGISTRATION_TTL_SECONDS, 60 * 60 * 24 * 90);
  });
});
