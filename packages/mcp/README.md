# `@entrepreneurialimpactcollective/bscs-mcp`

MCP adapters for Behavioral State-Change Selling. Thin 1:1 delegates over `@entrepreneurialimpactcollective/bscs-sdk`.

## Tools

| Tool | SDK operation |
| --- | --- |
| `bscs_diagnose` | `diagnose` |
| `bscs_design` | `design` |
| `bscs_audit` | `audit` |
| `bscs_evaluate` | `evaluate` |
| `bscs_calculate` | `calculate` |
| `bscs_reference` | `reference` |

Production servers register tools only (no resources, prompts, sampling, elicitation, or conformance tools).

## Local (stdio)

```bash
pnpm --filter @entrepreneurialimpactcollective/bscs-mcp start
```

Uses `serveStdio(factory, { legacy: "reject" })` — modern protocol only (`2026-07-28`).

## Remote

The Cloudflare Worker (`@entrepreneurialimpactcollective/bscs-worker`) wraps `createMcpHandler` (fresh server per request) with OAuth. See `docs/operations-runbook.md`.

## Result shape

Every tool returns the SDK JSON in both `structuredContent` and a single text content block. SDK `ok: false` maps to MCP `isError: true`. Unexpected rejections become `INTERNAL_ERROR` with a correlation ID (details redacted).
