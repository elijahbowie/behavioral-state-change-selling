# BSCS operations runbook

Operator procedures for the remote MCP Worker (`@entrepreneurialimpactcollective/bscs-worker`), OAuth, Cloudflare Access, logging, and rollback. **Secrets, DNS, and publish remain explicit operator actions** — this document does not authorize deploy.

Source methodology SHA-256 (lowercase):

`ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067`

## Architecture summary

| Surface | Behavior |
| --- | --- |
| `POST/GET /mcp` | MCP tools behind OAuth bearer tokens (`bscs:use`). Fresh server per request via Cloudflare `createMcpHandler` (`agents/mcp/server`). |
| `/authorize` | User consent UI. Protected by Cloudflare Access (including `?manage=1`). |
| `/token`, `/register`, `/.well-known/*` | Machine OAuth endpoints — reachable without Access; protected by OAuth protocol rules. |
| `OAUTH_KV` | Provider-owned clients, grants, codes, tokens, TTLs (**env-specific** namespace). |
| `SecurityState` DO | SQLite singleton: DCR rate counters + 10-minute consent anti-replay only. **Not** OAuth records. |

MCP tools (exactly six): `bscs_diagnose`, `bscs_design`, `bscs_audit`, `bscs_evaluate`, `bscs_calculate`, `bscs_reference`.

Production MCP: tools only — no resources, prompts, sampling, elicitation, or conformance tools.

Local stdio: `pnpm --filter @entrepreneurialimpactcollective/bscs-mcp start` → `serveStdio(factory, { legacy: "reject" })`.

Test-only Streamable HTTP (six production tools, not wired into Worker): `pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run registrar:start` → set `BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp`.

### Modern HTTP MCP requirements

Every modern HTTP POST must include:

- Header `MCP-Protocol-Version: 2026-07-28`
- Matching `params._meta["io.modelcontextprotocol/protocolVersion"]`
- Object-valued `params._meta["io.modelcontextprotocol/clientCapabilities"]`
- Matching `Mcp-Method`
- Matching `Mcp-Name` only for `tools/call`

Also enforced at the Worker edge: HTTPS, Host/Origin allowlists, JSON content negotiation, **256 KiB** body cap, redacted structured logging.

`server/discover` is optional; direct `tools/list` and `tools/call` must work.

#### Log queries

Workers Logs filters for MCP HTTP structured events (`mcpMethod` / `mcpName` / `latencyMs` are first-class fields). Happy-path `mcp_request` currently dual-writes the method string to both `mcpMethod` and `detail` for one release; migrate dashboards to `mcpMethod`/`mcpName`, then remove the `detail` method stuffing in a follow-up. WAF rule creation is a separate operator action.

```
event="mcp_request" AND mcpMethod="tools/call"
event="mcp_request" AND mcpName="bscs_diagnose"
event="mcp_request" AND mcpName="bscs_design"
event="mcp_request" AND mcpName="bscs_audit"
event="mcp_request" AND mcpName="bscs_evaluate"
event="mcp_request" AND mcpName="bscs_calculate"
event="mcp_request" AND mcpName="bscs_reference"
event="mcp_envelope_reject"
event="http_gate_reject"
event="payload_too_large"
event="dcr_register"
```

## OAuth / consent policy

Package: `@cloudflare/workers-oauth-provider@0.10.0` wrapping `/mcp`.

| Setting | Value |
| --- | --- |
| Scope | exact `bscs:use` |
| Resource | canonical MCP URI (`MCP_RESOURCE` var) |
| PKCE | S256 only (`allowPlainPKCE: false`) |
| Access token TTL | 1 hour |
| Refresh token TTL | 30 days |
| DCR client TTL | 90 days |
| Implicit | disabled |
| Token exchange (RFC 8693) | disabled |
| Origin-only audience matching | disabled (`resourceMatchOriginOnly: false`) |
| CIMD | enabled + `global_fetch_strictly_public` |
| DCR | compatibility fallback at `/register` |

### Cloudflare Access

- Protect **GET/POST `/authorize`** (and `?manage=1`) with an Access application.
- Leave `/token`, `/register`, and well-known routes **not** behind Access so machines can complete OAuth.
- Worker re-verifies the Access JWT against team JWKS, issuer (`https://{team}`), and audience (`CF_ACCESS_AUD`).
- Require end-user app identity; **reject Access service tokens**.
- Application `userId` is Access **`sub` only** — never email.

### Consent UI

- Escaped client name, redirect host, exact permission `bscs:use`, Approve/Deny.
- No scripts; keyboard accessible; `:focus-visible`; `Cache-Control: no-store`; `Referrer-Policy: no-referrer`; restrictive CSP.
- Consent POST: verified Access identity, same-origin, secure `__Host-bscs-consent` cookie (**SameSite=Lax** — Access OTP cross-site redirect safe; still blocks cross-site CSRF POSTs), CSRF match, expiry, atomic one-time consumption in `SecurityState`.
- Missing `resource` / `scope` on authorize GET or token POST are defaulted to `MCP_RESOURCE` + `bscs:use` (`withDefaultResource`); consent POST body is never rewritten.
- After Approve/Deny, non-loopback clients get HTTP 302. **Loopback** (`127.0.0.1` / `localhost` / `::1`) gets a no-script HTML continue page (meta refresh + link) because some browsers drop `Location` after an HTTPS Access/consent POST.
- Duplicate Approve (replay): DO returns `reason: replay`; Worker polls KV for the remembered redirect (`pollConsentReplayRedirect`, ~20 × 50ms).

### Grant management

Authenticated users open `/authorize?manage=1` to list and revoke grants via `OAUTH_PROVIDER.listUserGrants` / `revokeGrant`.

### DCR fail-closed

Registration is rejected (503/429) when any of these are missing/unavailable:

- `DCR_HMAC_SECRET`
- `CF-Connecting-IP`
- `SecurityState` Durable Object

Limits: **30/min global**, **5/min per HMAC-hashed actor** (HMAC of connecting IP).

### DCR sunset

Prefer CIMD for new clients. Keep `/register` enabled until Workers Logs show **no** `event="dcr_register"` with `outcome=allowed` for **14 consecutive calendar days**. Query: `event="dcr_register"`. Deny reasons appear as `outcome=denied` with `reason` / `status`. After the quiet window, disable DCR in a dedicated change. Rollback: one deploy restoring `/register`.

### KV eventual consistency

OAuth records live in Workers KV. After writes (register, authorize, token, revoke), readers may briefly observe stale state across colos. Clients should retry on `invalid_grant` / `invalid_client` shortly after mutation. `purgeExpiredData` is best-effort cleanup alongside KV TTLs.

### Daily purge

Cron (`0 4 * * *`) runs `purgeExpiredData(env, { batchSize: 100 })` plus consent-token cleanup on `SecurityState`.

## Deployment

### 1. Provision OAUTH_KV per environment

```bash
wrangler kv namespace create OAUTH_KV
wrangler kv namespace create OAUTH_KV --preview
# staging / production: separate namespaces; paste ids into packages/worker/wrangler.toml
```

Never share KV across staging and production.

### 2. Deny-all baseline Worker, then application deploy

1. Deploy a minimal Worker that returns `403` for all routes **and exports the same `SecurityState` DO class** (`src/baseline.ts` + `wrangler.baseline.toml`) to claim the hostname and apply SQLite DO migration `v1`.
2. Attach custom DNS only after Access policies and secrets are ready (staging may use `workers.dev` without custom DNS).
3. Deploy the application with **`wrangler deploy`** (not `wrangler versions upload` for promoted releases).

```bash
cd packages/worker
# first deploy (deny-all + SecurityState SQLite migration):
wrangler deploy -c wrangler.baseline.toml
# then application:
wrangler deploy --env staging
# after rehearsal (production only when authorized):
# wrangler deploy --env production
```

### 3. Staging / rollback rehearsal (required before production)

1. Deploy staging with staging KV, Access AUD, and secrets.
2. Smoke: OAuth CIMD + DCR, consent approve/deny, bearer `tools/call`.
3. Record prior deployment: `wrangler deployments list --env staging`.
4. Practice rollback: `wrangler rollback <baseline-version-id> --env staging`.
5. Re-deploy application; promote to production only after the same checklist passes.

### Staging rehearsal evidence (2026-08-05)

| Item | Value |
| --- | --- |
| Operator | `director@eicimpact.org` (wrangler OAuth) |
| Account | `78b5cd80a13b55be136c10cb30e4012e` |
| Workers subdomain | `director-78b` |
| Staging URL | https://bscs-mcp-staging.director-78b.workers.dev |
| MCP resource | https://bscs-mcp-staging.director-78b.workers.dev/mcp |
| `OAUTH_KV` (staging) | `f1ae586c44c7406ca6af576b66094caa` (title `OAUTH_KV_BSCS_STAGING`) |
| `OAUTH_KV` preview | `8c032c1cae9a4f60a49352877812e74f` |
| DO | `SecurityState` SQLite via migration tag `v1` (no legacy tags) |
| Secret | `DCR_HMAC_SECRET` set via `openssl rand -hex 32 \| wrangler secret put DCR_HMAC_SECRET --env staging` |
| Access team | `eicollective.cloudflareaccess.com` |
| Access app | `BSCS MCP staging authorize` id `b4cbe851-1dfd-4e13-9831-7dd8bbf02d27` |
| Access AUD | `693a453dd5656baabe4d5b3d719fe16a69e1bff7d189380f3c04d9b66c8829d3` |
| Access policy | reusable `Allow Elijah` (`368632f8-aa89-40e8-aa89-b09792f036e1`) on `/authorize` + `/authorize*` only |
| JWKS | `https://eicollective.cloudflareaccess.com/cdn-cgi/access/certs` (reachable) |
| Baseline version | `37386f2a-c4a6-4b36-a0e7-4936d97107ea` (403 Forbidden) |
| App version (post-rehearsal) | `1a644d1b-7bf7-4bd2-9da0-dd5aba4710a6` (redirect/replay extract deploy) |
| Rollback | `wrangler rollback 37386f2a-c4a6-4b36-a0e7-4936d97107ea --env staging` → 403 confirmed; then re-deployed app |
| Smoke | AS metadata 200 + CIMD; PRM 200; DCR `/register` 201; `/token` 401 without client (no Access); `/authorize` 302 → Access login; `/mcp` 401 without bearer |
| Cron | `0 4 * * *` confirmed on `bscs-mcp-staging` (purge + consent cleanup) |

Commands actually run (staging only; no production DNS/routes; no npm publish):

```bash
wrangler kv namespace create "OAUTH_KV_BSCS_STAGING"
wrangler kv namespace create "OAUTH_KV_BSCS_STAGING_PREVIEW" --preview
# Access app created via Cloudflare API (see IDs above)
openssl rand -hex 32 | wrangler secret put DCR_HMAC_SECRET --env staging
wrangler deploy -c wrangler.baseline.toml
wrangler deploy --env staging
wrangler deployments list --env staging
wrangler rollback 37386f2a-c4a6-4b36-a0e7-4936d97107ea --env staging
wrangler deploy --env staging
```

Auth conformance (same day — **PASS** after loopback HTML continue + CSRF SameSite=Lax):

```bash
# DCR client used for suite (redirect http://127.0.0.1:8790/callback):
# client_id=trWhgFCtVBsf2BjY
BSCS_AUTH_ISSUER_URL=https://bscs-mcp-staging.director-78b.workers.dev \
BSCS_AUTH_CLIENT_ID=trWhgFCtVBsf2BjY \
BSCS_AUTH_CALLBACK_PORT=8790 \
pnpm conformance:auth
```

| Scenario | Result |
| --- | --- |
| `authorization-server-metadata-endpoint` | **PASS** (2/2 checks; CIMD `true`) |
| `authorization-code-grant` | **PASS** (1/1) — Access OTP + consent Approve; loopback HTML continue delivered code to `127.0.0.1:8790` |

Code change required for Workers boot: `@entrepreneurialimpactcollective/bscs-sdk` `decimal.ts` now uses default ESM import of `decimal.js-light` (createRequire/`import.meta.url` fails on Workers). SDK tests pass.

### Staging ops drill — secret rotation / revoke / purge (2026-08-05)

| Step | Evidence |
| --- | --- |
| Secret rotation | `openssl rand -hex 32 \| wrangler secret put DCR_HMAC_SECRET --env staging` → Success |
| DCR after rotation | `POST /register` → **201** (`_kobZfKqyQKGEGFS`, later `lpf2dVkjqp6c5C4n`) |
| Client revocation | Deleted remote KV keys `client:CHNo8j_IBvIlBQ3Y`, `client:_kobZfKqyQKGEGFS`, `client:lpf2dVkjqp6c5C4n` via `wrangler kv key delete --remote --namespace-id=f1ae586c44c7406ca6af576b66094caa …` |
| Grant + token revocation | Deleted `grant:4167902e-…:j8b1kn4romSJXy53` and matching `token:…` (prior auth-suite grant) |
| Clients retained | `client:trWhgFCtVBsf2BjY` (auth suite), `client:UD_uYW3WyamzEMdg` |
| Purge / consent cleanup | Cron `0 4 * * *` live on staging (API + wrangler deploy output). Automatic `purgeExpiredData({ batchSize: 100 })` + DO `/consent/cleanup`. No public operator route (by design). Manual KV deletes above stand in for immediate revoke. |

**Note:** Always pass `--remote` to `wrangler kv key …` against staging/production namespaces. Without it, wrangler targets local simulation and does not mutate live KV.

### 4. Secrets / DNS / publish (operator-only)

| Item | Action |
| --- | --- |
| DCR HMAC | `wrangler secret put DCR_HMAC_SECRET --env <env>` |
| Access AUD / team | Wrangler `[vars]` + Access dashboard |
| Custom domain | Cloudflare DNS → Worker route |
| Publish | Explicit operator `wrangler deploy` |

Never commit secrets.

### 5. Workers Logs retention

Platform default: **3 days (Free)** / **7 days (Paid)**. Do not log Authorization headers, cookies, tokens, raw bodies, or SDK exception text. Correlation IDs only for faults.

## Secret rotation

1. Generate a new `DCR_HMAC_SECRET`.
2. `openssl rand -hex 32 | wrangler secret put DCR_HMAC_SECRET --env <env>`.
3. DCR actor buckets reset (HMAC input changed); global bucket unchanged.
4. Smoke: `POST /register` should still return 201.
5. Rotate Access AUD only with a coordinated window (prefer maintenance).

## Revocation

- User self-service: `/authorize?manage=1`.
- Operator: delete OAuth client (`deleteClient`) to revoke its grants/tokens, or revoke individual grants.
- Staging-equivalent without code change: `wrangler kv key delete --remote --namespace-id=<OAUTH_KV> client:<id>` (and matching `grant:` / `token:` keys). Prefer provider `deleteClient` when calling from a Worker one-off.
- Compromised refresh tokens: revoke the grant; client must re-consent.

## Purge

- Automatic: KV TTLs + daily `purgeExpiredData({ batchSize: 100 })` via cron `0 4 * * *`.
- Manual: call `purgeExpiredData` and `SecurityState` `/consent/cleanup` from an operator one-off (not shipped as a public route). Immediate revoke via remote KV key delete is acceptable for staging drills.

## Consent cleanup

Consumed or expired consent anti-replay rows are deleted on the daily cron. Safe to invoke `/consent/cleanup` on the singleton DO anytime (no public HTTP route).

## Rollback

1. `wrangler deployments list --env <env>`
2. `wrangler rollback [deployment-id] --env <env>`
3. Confirm Access still covers `/authorize`, secrets still present, KV binding unchanged.
4. Re-run staging smoke against the rolled-back version.

## Baseline deny-all Worker

Use `packages/worker/src/baseline.ts` with `packages/worker/wrangler.baseline.toml` (exports `SecurityState`, returns 403). Deploy once before the application Worker on a new environment.

## Local verification (no live CF credentials)

```bash
pnpm install
pnpm --filter @entrepreneurialimpactcollective/bscs-sdk build
pnpm --filter @entrepreneurialimpactcollective/bscs-mcp build
pnpm --filter @entrepreneurialimpactcollective/bscs-worker build
pnpm smoke:stdio          # modern stdio handshake + six tools
pnpm smoke:worker         # module boot + mock-env /health
pnpm check:no-fixtures
# optional official suites (test-only registrar — six production tools):
pnpm --filter @entrepreneurialimpactcollective/bscs-conformance run registrar:start
BSCS_CONFORMANCE_URL=http://127.0.0.1:3921/mcp pnpm conformance
```

Operator-only for live staging: Access policies, real `OAUTH_KV` ids, `DCR_HMAC_SECRET`, DNS, `wrangler deploy`.

## Production cutover checklist (operator-gated — do not guess hostnames)

### Production cutover evidence (2026-08-05 / 2026-08-06 UTC)

| Item | Value |
| --- | --- |
| Operator | `director@eicimpact.org` (wrangler OAuth) |
| Account | `78b5cd80a13b55be136c10cb30e4012e` |
| Workers subdomain | `director-78b` |
| **Public origin** | https://bscs-mcp.director-78b.workers.dev |
| **MCP resource** | https://bscs-mcp.director-78b.workers.dev/mcp |
| Custom DNS | Not attached yet (follow-up only; workers.dev is live) |
| `OAUTH_KV` (production) | `d9c15c181aa0409ba94e23ee94ea1d10` (title `OAUTH_KV_BSCS_PRODUCTION`) |
| `OAUTH_KV` preview | `f4d7b69dc86c4e699b30f23623ba6d12` (title `OAUTH_KV_BSCS_PRODUCTION_PREVIEW`) |
| DO | `SecurityState` SQLite via migration tag `v1` |
| Secret | `DCR_HMAC_SECRET` set via `openssl rand -hex 32 \| wrangler secret put DCR_HMAC_SECRET --env production` |
| Access team | `eicollective.cloudflareaccess.com` |
| Access app | `BSCS MCP production authorize` id `76f27707-9f9a-40b1-a31c-2aeca5b518e5` |
| Access AUD | `b8b79838e437816d314038ec0129d10057744bb97fe4ec59765faeef51c98662` |
| Access policy | reusable `Allow Elijah` (`368632f8-aa89-40e8-aa89-b09792f036e1`) on `/authorize` + `/authorize*` only |
| Baseline version | `4fcf9b69-a1ee-4f82-905b-41752f4c6698` (deny-all via `wrangler.baseline.production.toml`) |
| App version | `928de3af-a522-444d-936f-f76eb85b8869` (`wrangler deploy --env production`) |
| Cron | `0 4 * * *` on `bscs-mcp` |
| Smoke | AS metadata 200 + CIMD; PRM 200; DCR `/register` 201 (`jpIuomkEzfuhSjC9`); `/token` 401 without client; `/authorize` 302 → Access; `/mcp` 401 without bearer |
| Staging intact | https://bscs-mcp-staging.director-78b.workers.dev AS metadata still 200 |

Commands actually run:

```bash
cd packages/worker
wrangler kv namespace create "OAUTH_KV_BSCS_PRODUCTION"
wrangler kv namespace create "OAUTH_KV_BSCS_PRODUCTION_PREVIEW" --preview
# Access app created via Cloudflare API (IDs above); AUD wired into wrangler.toml
openssl rand -hex 32 | wrangler secret put DCR_HMAC_SECRET --env production
wrangler deploy -c wrangler.baseline.production.toml
wrangler deploy --env production
```

Auth conformance against production (**PASS**):

```bash
# DCR client (redirect http://127.0.0.1:8790/callback):
# client_id=jpIuomkEzfuhSjC9
BSCS_AUTH_ISSUER_URL=https://bscs-mcp.director-78b.workers.dev \
BSCS_AUTH_CLIENT_ID=jpIuomkEzfuhSjC9 \
BSCS_AUTH_CALLBACK_PORT=8790 \
pnpm conformance:auth
```

| Scenario | Result |
| --- | --- |
| `authorization-server-metadata-endpoint` | **PASS** (2/2; CIMD `true`) |
| `authorization-code-grant` | **PASS** (1/1) |

### npm publish

Scope: **`@entrepreneurialimpactcollective`** (org owned by `elijahbowie`). Do **not** use `@bscs` (unavailable).

| Package | Latest | Status |
| --- | --- | --- |
| `@entrepreneurialimpactcollective/bscs-sdk` | `0.1.2` | **Published** 2026-08-06 (`0.1.0`–`0.1.2` on registry; `dist-tags.latest` = `0.1.2`) |
| `@entrepreneurialimpactcollective/bscs-mcp` | `0.1.2` | **Published** 2026-08-06 (`0.1.0`–`0.1.2`; mcp dep rewritten to sdk `0.1.2`) |
| `@entrepreneurialimpactcollective/bscs-conformance` | — | **Do not publish** (test-only) |
| `@entrepreneurialimpactcollective/bscs-worker` / `@entrepreneurialimpactcollective/bscs-compiler` | — | Not V1 npm deliverables (`private: true`) |

`0.1.2` includes closed in-repo audit fixes (plain search excerpts ≤240, value-key NFKC/sort, extra tests).

Registry URLs:

- https://www.npmjs.com/package/@entrepreneurialimpactcollective/bscs-sdk
- https://www.npmjs.com/package/@entrepreneurialimpactcollective/bscs-mcp
- https://registry.npmjs.org/@entrepreneurialimpactcollective/bscs-sdk/-/bscs-sdk-0.1.2.tgz
- https://registry.npmjs.org/@entrepreneurialimpactcollective/bscs-mcp/-/bscs-mcp-0.1.2.tgz

```bash
npm view @entrepreneurialimpactcollective/bscs-sdk version
npm view @entrepreneurialimpactcollective/bscs-mcp version
# → 0.1.2
```

**Security:** Revoke any npm token that was pasted into chat after publish: https://www.npmjs.com/settings/elijahbowie/tokens

### Do not

- Share staging `OAUTH_KV` with production
- Put Access in front of `/token` or `/register`
- Deploy production from CI without this checklist
- Commit secrets or real AUD values into a public fork without review
