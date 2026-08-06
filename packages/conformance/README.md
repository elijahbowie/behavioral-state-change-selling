# `@entrepreneurialimpactcollective/bscs-conformance`

Test-only acceptance and MCP conformance harness. **Never** add this package (or its registrar/fixtures) as a dependency of `@entrepreneurialimpactcollective/bscs-sdk`, `@entrepreneurialimpactcollective/bscs-mcp`, `@entrepreneurialimpactcollective/bscs-worker`, or `@entrepreneurialimpactcollective/bscs-compiler` production graphs.

## Pin

| Field | Value |
| --- | --- |
| npm | `@modelcontextprotocol/conformance@0.2.0-alpha.10` |
| git SHA | `a9896553900a2ef61787b57adfcbbe936a8ab1f9` |
| scenarios | https://github.com/modelcontextprotocol/conformance/blob/a9896553900a2ef61787b57adfcbbe936a8ab1f9/src/scenarios/index.ts |
| draft count | **19** |
| expected failures | none (`expected-failures.yml` empty lists) |

## Commands

```bash
# Unit / codec / pin / no-fixture tests
pnpm test:conformance

# Official active + draft against local everything-style registrar (zero expected failures)
pnpm conformance
# alias:
pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run conformance:local

# Or point at an already-running registrar:
pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run registrar:start
BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp pnpm conformance:active
BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp pnpm conformance:draft

# Authorization scenarios — separate from server suites; needs a real issuer (no fake CF Access).
# Runs metadata + code-grant in one process (official CLI shares metadata details).
# code-grant waits up to 5 minutes for browser Access + consent.
BSCS_AUTH_ISSUER_URL=https://bscs-mcp-staging.director-78b.workers.dev \
BSCS_AUTH_CLIENT_ID=… \
BSCS_AUTH_CALLBACK_PORT=8790 \
pnpm conformance:auth
# or BSCS_AUTH_SETTINGS_FILE=./auth-settings.json

pnpm check:no-fixtures
```

## Test-only registrar

`src/registrar/everything-server.ts` is adapted from the official TypeScript SDK everything-server (dual-era):

- **Active (2025 sessionful):** tools/resources/prompts/logging/progress/sampling/elicitation/SSE
- **Draft (2026-07-28):** `server/discover`, caching hints, header validation, `x-mcp-header` / `Mcp-Param-*`, InputRequiredResult + `createRequestStateCodec`

Production `@entrepreneurialimpactcollective/bscs-mcp` registers only `bscs_*` tools and must not import this package.

## Auth (separate)

Authorization scenarios (`authorization-server-metadata-endpoint`, `authorization-code-grant`) are **not** started by the local registrar. Operators must provide a real staging issuer via `BSCS_AUTH_ISSUER_URL` (+ client) or `BSCS_AUTH_SETTINGS_FILE`. Do not fabricate Cloudflare Access JWTs in CI.

## Latest local results (this harness)

| Suite | Scenarios | Checks | Failures |
| --- | --- | --- | --- |
| active | 30 | 42 | **0** |
| draft | 19 | 85 | **0** |

## Wired vs blocked

| Item | State |
| --- | --- |
| Everything-style test-only registrar | **Wired / green** |
| Active + draft official suites (empty expected-failures) | **Wired / green** |
| `fromJsonSchema` / `Mcp-Param-*` / requestState codec unit tests | **Wired / green** |
| No-fixture production graph check | **Wired / green** |
| Auth scenarios | Staging issuer **PASS** (metadata+CIMD + code-grant; client `trWhgFCtVBsf2BjY`; loopback HTML continue) |
| Staged KV/baseline/application/rollback | **Rehearsed 2026-08-05** on staging (`docs/operations-runbook.md`) |
| Secret rotation / revoke / purge drill | **Drilled 2026-08-05** (`docs/operations-runbook.md`) |
| Production DNS / KV / Access / npm publish | **Operator-blocked** — see runbook production cutover checklist |
