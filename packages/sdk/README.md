# `@entrepreneurialimpactcollective/bscs-sdk`

Deterministic TypeScript SDK for Behavioral State-Change Selling methodology operations.

No LLM. No NLP. No customer storage. Expected validation failures return `Result`; unexpected faults reject.

## Public API

```ts
import {
  diagnose,
  design,
  audit,
  evaluate,
  calculate,
  reference,
  createSdk,
  loadManifest,
  MANIFEST,
  MANIFEST_SOURCE_SHA256,
} from "@entrepreneurialimpactcollective/bscs-sdk";
```

## Manifest

Compiler output is committed at `src/generated/`:

```ts
import manifest from "@entrepreneurialimpactcollective/bscs-sdk/generated/manifest.json" with { type: "json" };
import { MANIFEST_SOURCE_SHA256, METHODOLOGY_VERSION } from "@entrepreneurialimpactcollective/bscs-sdk";
```

`loadManifest()` / `MANIFEST` expose the rich shape (`nodes`, `spine`, `ladder`, `artifactSchemas`, `derivedArtifacts`) and flat search rows (`entries`, `sourceHash`, `sourceBase64url`). See `packages/compiler/MANIFEST.md`.

Source SHA-256: `ca35eda7c9142d59a05f47edcb497b7ddecf7ef3351d93f9f898b12a7cb29067`.

Playbook nodes are reference-only (`content.referenceOnly: true`) and are not writable artifact kinds.

## Operations

| Operation | Purpose |
|-----------|---------|
| `diagnose` | Map Q1–Q9 answers to coexisting barrier candidates |
| `design` | Normalize one artifact draft; status + readiness |
| `audit` | Cross-bundle checks for 1–50 drafts |
| `evaluate` | Closed transition assessment with guardrails + route |
| `calculate` | `status-quo-burden` and `net-decision-value` only |
| `reference` | Exact get + deterministic ranked search with cursors |
