/**
 * Methodology manifest types — mirrors `@entrepreneurialimpactcollective/bscs-compiler` output
 * (`packages/compiler/MANIFEST.md`).
 *
 * Primary import:
 *   import manifest from "@entrepreneurialimpactcollective/bscs-sdk/generated/manifest.json" with { type: "json" };
 *   import { MANIFEST_SOURCE_SHA256 } from "@entrepreneurialimpactcollective/bscs-sdk";
 */

import type { ArtifactKind } from "../types/common.js";

export type ByteSpan = {
  start: number;
  end: number;
  sha256: string;
};

export type ManifestEntry = {
  id: string;
  title: string;
  order: number;
  searchText: string;
  html: string;
  markdown: string;
  kind?: string;
  sectionNumbers?: number[];
};

export type ManifestNodeContent = {
  title?: string;
  html?: string;
  markdown?: string;
  sectionNumber?: number;
  /** Playbook sequences are reference-only — not writable artifact kinds. */
  referenceOnly?: boolean;
  writableArtifactKind?: string | null;
  [key: string]: unknown;
};

export type ManifestNode = {
  id: string;
  kind: string;
  title: string;
  sourceOrder: number;
  parentId?: string;
  searchText: string;
  span: ByteSpan;
  content: ManifestNodeContent;
};

export type ManifestSpineRow = {
  step: number;
  title: string;
  stateChangingJob: string;
  mechanism: string;
  howToExecute: string;
  transitionTest: string;
};

export type ManifestLadderStep = {
  step: number;
  name: string;
  description: string;
};

export type ArtifactSchemaField = {
  name: string;
  path: string;
  required: boolean;
  description: string;
};

export type ArtifactSchema = {
  kind: ArtifactKind | string;
  title: string;
  ownerId: string;
  fields: ArtifactSchemaField[];
  notes?: string;
};

export type DerivedArtifact = {
  kind: string;
  id: string;
  ownerId: string;
  span: ByteSpan;
};

export type ManifestInventory = {
  parts: number;
  sections: number;
  tables: number;
  playbooks: number;
  modes: number;
  spineRows: number;
  ladderSteps: number;
  containerFamilies: number;
  briefs: number;
  governingRules: number;
  workedExampleContainers: number;
};

export type MethodologyManifest = {
  methodologyVersion: string;
  /** Lowercase hex SHA-256 of original HTML bytes. */
  sourceSha256: string;
  /** Alias of sourceSha256 for flat SDK consumers. */
  sourceHash: string;
  sourceByteLength?: number;
  sourceBytesBase64Url?: string;
  /** Alias of sourceBytesBase64Url. */
  sourceBase64url?: string;
  inventory: ManifestInventory;
  /** Flat search/reference rows. */
  entries: ManifestEntry[];
  /** Full typed nodes with byte spans. */
  nodes: ManifestNode[];
  /** Compiler-owned 12-row spine literal. */
  spine: ManifestSpineRow[];
  /** Compiler-owned 10-step ladder literal. */
  ladder: ManifestLadderStep[];
  artifactSchemas: ArtifactSchema[];
  derivedArtifacts: DerivedArtifact[];
};
