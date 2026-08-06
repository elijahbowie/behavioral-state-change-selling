# `@entrepreneurialimpactcollective/bscs-worker`

Cloudflare Worker hosting the BSCS remote MCP server behind `@cloudflare/workers-oauth-provider@0.10.0`.

See **[docs/operations-runbook.md](../../docs/operations-runbook.md)** for provisioning, Access, secrets, staging/rollback, and purge.

## Local

```bash
pnpm --filter @entrepreneurialimpactcollective/bscs-worker dev
```

Requires Wrangler auth and placeholder KV / secrets for a full OAuth path. Unit tests run without live Cloudflare credentials.
