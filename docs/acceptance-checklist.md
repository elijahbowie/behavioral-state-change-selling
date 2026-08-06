# BSCS Acceptance Checklist

Release only after every item below is checked. Assumptions for v1:

- English-only
- Source content trusted **only at build**; runtime callers are untrusted
- ESM, Node 22+, Cloudflare Workers (browser / CJS / other SDKs deferred)
- No persuasion, NLP, psychological inference, or causal attribution
- Caller confirmation exclusively controls dominant-state and outcome judgments

Pinned MCP scenarios: [`a989655…/src/scenarios/index.ts`](https://github.com/modelcontextprotocol/conformance/blob/a9896553900a2ef61787b57adfcbbe936a8ab1f9/src/scenarios/index.ts) via `@modelcontextprotocol/conformance@0.2.0-alpha.10`.

Canonical source SHA-256: `ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067` (enforced by `pnpm check:manifest`).

## Release gate (must all pass)

| Gate | How | Status |
| --- | --- | --- |
| Clean locked install | `pnpm install --frozen-lockfile` | ✅ verified 2026-08-06 (`BSCS_SMOKE_ALLOW_SKIP=0 pnpm gate`) |
| Strict types | `pnpm typecheck` | ✅ verified 2026-08-06 (compiler, sdk, mcp, worker, conformance) |
| Every required test | `pnpm test` | ✅ verified 2026-08-06 (compiler 15 · sdk 110 · mcp 15 · worker 42 · conformance 17) |
| Manifest SHA + inventory | `pnpm check:manifest` | ✅ verified 2026-08-06 (SHA `ca35eda7…`, inventory counts) |
| Deterministic generated diff | `pnpm check:generated-diff` | ✅ verified 2026-08-06 (hard fail; stable) |
| SDK tarball import | `pnpm pack-smoke` | ✅ verified 2026-08-06 (pack + entry import + `createSdk().diagnose`) |
| stdio MCP smoke | `pnpm smoke:stdio` | ✅ verified 2026-08-06 (`BSCS_SMOKE_ALLOW_SKIP=0`; six tools runtime) |
| Worker smoke (wrangler dry-run, no deploy) | `pnpm smoke:worker` | ✅ verified 2026-08-06 (`BSCS_SMOKE_ALLOW_SKIP=0`; dry-run, no publish) |
| Clean conformance (active + all 19 draft, zero expected failures) | `pnpm conformance` (starts test-only registrar) | ✅ verified 2026-08-06 (active 30/30 · 42 checks; draft 19/19 · 85 checks; 0 failures) |
| Authorization scenarios (separate) | `BSCS_AUTH_ISSUER_URL=… pnpm conformance:auth` | ✅ **PASS 2026-08-05** staging; ✅ **PASS 2026-08-06** production (`jpIuomkEzfuhSjC9`) |
| Production graph has no fixture modules | `pnpm check:no-fixtures` | ✅ verified 2026-08-06 |
| Staged KV / baseline / application / rollback **rehearsal** | Manual — document evidence below; **do not live-deploy from CI** | ✅ **staging rehearsal 2026-08-05** — see table below + `docs/operations-runbook.md` |

Orchestrator: `pnpm gate` (local soft-skips for auth when issuer unset) or `BSCS_GATE_STRICT=1 pnpm gate`.

---

## Compiler

- [x] Golden inventory matches required counts (22 parts, 45 numbered sections, 12 tables, 9 playbooks, 4 modes, 12 spine rows, 10 ladder steps, 7 container families, 4 briefs, 10 governing rules, 8 worked-example containers) — `pnpm check:manifest` / `pnpm test:compiler`
- [x] Every byte span / hash verified — source SHA `ca35eda7…` embedded in generated manifest
- [x] Derived artifact spans correct — covered by compiler suite
- [x] Repeated headings handled — covered by compiler suite
- [x] Non-BMP text handled — covered by compiler suite
- [x] CRLF / LF normalization covered — covered by compiler suite
- [x] Source-mutation failure path covered — covered by compiler suite
- [x] Excerpts and canonical Markdown verified — covered by compiler suite
- [x] Generated output deterministic — `pnpm check:generated-diff`

## SDK

- [x] All diagnosis mappings — `packages/sdk/tests/diagnose.test.ts`
- [x] Partial / coexisting / dominant cases — diagnose (coexisting; `dominantState` always null until caller confirms)
- [x] Draft-versus-malformed behavior — design unknown keys / singular-rule failures → `INVALID_INPUT`
- [x] All sixteen schemas and completion paths — `schemas-complete.test.ts`
- [x] Immutable spine / ladder — design injects compiler literals; override rejected
- [x] Singular rules — behavior-spec next action; individual-asset action; container transition (`SINGULAR_RULE`)
- [x] Criterion normalization / collision — NFKC + whitespace collapse + code-point sort; collision → `INVALID_INPUT`
- [x] Attestations — readiness requires hard attestations met (design/audit)
- [x] References — unresolved → finding + readiness false; index resolves; `DUPLICATE_REFERENCE_TARGET` tested
- [x] Invariant continuity — audit missing unknown/not ready; conflicting IDs fail
- [x] Exact finding order, status precedence, readiness, explicit null forms — `fail > unknown > pass`; `sortFindings`; diagnose/evaluate null forms
- [x] **Pack entry imports under Node ESM** — `pnpm pack-smoke`

## Evaluation

- [x] Missing judgment — `evaluate.test.ts`
- [x] Engagement-only evidence — `evaluate.test.ts`
- [x] Both direct conflicts — changed/not_changed conflict paths
- [x] Mixed / unknown nonaggregation — `evaluate.test.ts`
- [x] All guardrails — eight negatives + two positives
- [x] Success semantics — `successful: boolean | null`
- [x] All routing / null branches — route object always set on ok (`branch` includes `inconclusive`); `successful: null` is the null judgment branch

## Calculation / reference

- [x] Discriminants — status-quo-burden vs net-decision-value only
- [x] Bounds — ≤24 sig digits; no exponent
- [x] Negative net result — covered
- [x] Unsupported kind — `UNSUPPORTED_CALCULATION`
- [x] Source formats — HTML exact span; Markdown canonical; plain ≤240
- [x] Search excerpts always plain ≤240 cp (even when `format` is html/markdown)
- [x] Ranking — exact ID/title → prefix → substring → body; ties source order then ID (`reference.test.ts`)
- [x] Pagination — cursor round-trip
- [x] Cursor tampering — `INVALID_CURSOR`
- [x] Query / type / version / source mismatches — `INVALID_CURSOR`

## MCP

- [x] stdio and Worker surfaces — `serveBscsStdio` + Worker `createMcpHandler`; smokes
- [x] discover / no-discover — draft suite covers discover; production tools/list+call work without it (`pnpm smoke:stdio`)
- [x] Required / mismatched headers and `_meta` fields — `packages/mcp/tests/http.test.ts`
- [x] Missing / malformed client capabilities — http tests
- [x] Both legacy rejections — stdio + remote default `legacy: "reject"`
- [x] 256 KiB payload cap — http tests + Worker gate
- [x] Exactly six production tools (`bscs_diagnose` … `bscs_reference`) — `pnpm smoke:stdio` (static + runtime)
- [x] Runtime-fault redaction (`INTERNAL_ERROR` + correlation ID) — adapters test
- [x] Production exposes no resources, prompts, sampling, elicitation, or conformance tools — tools-only registration test + `check:no-fixtures`
- [x] Raw `x-mcp-header` preserved via `fromJsonSchema` — harness unit test + draft `http-custom-header-server-validation`
- [x] `Mcp-Param-*` validation — draft suite (SEP-2243) + harness helpers
- [x] Integrity-protected `requestState` via official `createRequestStateCodec` — draft `input-required-result-tampered-state` / `request-state`
- [x] Active server suite clean (zero expected failures) — 30 scenarios / 42 checks
- [x] All **19** draft server scenarios clean (zero expected failures) — 85 checks
- [x] Suites run against a **separate test-only registrar** (`packages/conformance` everything-server; not `@entrepreneurialimpactcollective/bscs-mcp`)
- [x] Production packages do not depend on fixture modules — `pnpm check:no-fixtures`

## OAuth

- [x] Missing KV / IP / secret / DO fail-closed paths — `assertOauthKvAvailable` + DCR unit tests (HMAC / IP / DO)
- [x] Metadata discovery — staging AS metadata + CIMD PASS
- [x] Access JWT negative matrix — signed RSA matrix (issuer/aud/exp/service-token/signature) in `gap-coverage.test.ts`
- [x] Consent approval / denial, CSRF, identity binding, expiry, concurrent replay — SameSite=Lax `__Host-` cookie; cookie+form match when cookie present; Access-tolerant form-only when cookie stripped (documented); DO consume paths + KV replay poll; staging/prod code-grant PASS
- [x] CIMD SSRF cases — CIMD + `global_fetch_strictly_public` (platform); staging/prod CIMD check PASS
- [x] DCR limits — 30/min global, 5/min actor; over-limit unit tests in `gap-coverage.test.ts`
- [x] PKCE / resource / audience / scope (`bscs:use`) — policy constants; `withDefaultResource` injects resource+scope; staging code-grant PASS
- [x] Token rotation / expiry / revocation — provider TTLs; staging grant+token KV delete drill 2026-08-05
- [x] Logging and accessibility — redacted structured logs; consent UI focus-visible / no-script
- [x] Loopback HTML continue redirect — unit tests + staging auth code-grant PASS
- [x] Consent replay poll (double-submit) — `pollConsentReplayRedirect` unit tests
- [x] Authorization scenario `authorization-server-metadata-endpoint` (incl. CIMD) against staging issuer — **PASS** 2026-08-05
- [x] Authorization scenario `authorization-code-grant` — **PASS** 2026-08-05 (loopback HTML continue after consent; client `trWhgFCtVBsf2BjY`)
- [x] Authorization scenarios against **production** issuer — **PASS** 2026-08-06 (metadata 2/2 + CIMD; code-grant 1/1; client `jpIuomkEzfuhSjC9`)
  - Set `BSCS_AUTH_ISSUER_URL` + `BSCS_AUTH_CLIENT_ID` or `BSCS_AUTH_SETTINGS_FILE`
  - Staging issuer: `https://bscs-mcp-staging.director-78b.workers.dev`
  - Production issuer: `https://bscs-mcp.director-78b.workers.dev`

## Staged rehearsal (document only — no live production deploy)

Record date, operator, environment (staging), and evidence links:

| Step | Evidence |
| --- | --- |
| KV provision / binding (`OAUTH_KV`) | ✅ 2026-08-05 staging `f1ae586c44c7406ca6af576b66094caa` (+ preview `8c032c1cae9a4f60a49352877812e74f`); bound in `packages/worker/wrangler.toml` `[env.staging]` |
| Baseline capture (config, secrets refs, worker version) | ✅ deny-all `src/baseline.ts` / `wrangler.baseline.toml`; version `37386f2a-c4a6-4b36-a0e7-4936d97107ea`; `DCR_HMAC_SECRET` present; DO `SecurityState` migration `v1` |
| Application (staged Worker + Access app) | ✅ version `1a644d1b-7bf7-4bd2-9da0-dd5aba4710a6` (post redirect/replay extract); Access app `b4cbe851-1dfd-4e13-9831-7dd8bbf02d27` AUD `693a453dd…`; URL https://bscs-mcp-staging.director-78b.workers.dev |
| Rollback drill (prior version restored; grants/tokens behavior noted) | ✅ rolled back to baseline `37386f2a…` (403); KV/DO bindings unchanged; re-deployed app afterward |
| Secret rotation / grant+client revocation / purge / consent cleanup | ✅ **drilled 2026-08-05** — see runbook “Ops drill” table |

## Production cutover (2026-08-05 / 2026-08-06 UTC)

| Step | Evidence |
| --- | --- |
| KV provision / binding (`OAUTH_KV`) | ✅ production `d9c15c181aa0409ba94e23ee94ea1d10` (+ preview `f4d7b69dc86c4e699b30f23623ba6d12`); bound in `[env.production]` — **not** staging ids |
| Baseline then application | ✅ baseline `4fcf9b69-a1ee-4f82-905b-41752f4c6698`; app `928de3af-a522-444d-936f-f76eb85b8869`; `DCR_HMAC_SECRET` present |
| Access app | ✅ `BSCS MCP production authorize` id `76f27707-9f9a-40b1-a31c-2aeca5b518e5` AUD `b8b79838e437816d314038ec0129d10057744bb97fe4ec59765faeef51c98662` |
| Public origin / MCP resource | ✅ https://bscs-mcp.director-78b.workers.dev · https://bscs-mcp.director-78b.workers.dev/mcp |
| Smoke + auth conformance | ✅ AS/CIMD/PRM/DCR/token/authorize/mcp; `pnpm conformance:auth` **PASS** (metadata + code-grant) |
| Staging intact | ✅ https://bscs-mcp-staging.director-78b.workers.dev still healthy |
| npm publish `@entrepreneurialimpactcollective/bscs-sdk` / `@entrepreneurialimpactcollective/bscs-mcp` | ✅ **published 2026-08-06** — latest `0.1.2` (also `0.1.0`–`0.1.1`); `npm view` confirmed. See runbook § npm publish |

---

## Remaining gaps (operator-only)

- **Custom DNS** for production (optional follow-up) — workers.dev origin is live and healthy (AS/PRM 200 + CIMD).
- **Revoke chat-shared npm tokens** at https://www.npmjs.com/settings/elijahbowie/tokens after the 0.1.2 publish (token was session-only; still revoke).
- **Consent `__Host-` cookie on Access POST** — plan requires cookie on every consent POST; Access on workers.dev may strip non-CF cookies. Implementation enforces cookie+form match when the cookie is present; form CSRF + DO one-time consume binds the grant when Access omits the cookie. Documented in `consent-csrf.ts`. Not a code deferral of browser/CJS/Python — platform limitation on workers.dev.

See **[docs/operations-runbook.md](operations-runbook.md)** § Production cutover evidence / npm publish and `packages/conformance/README.md`.
