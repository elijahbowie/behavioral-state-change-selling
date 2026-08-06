/** Expected inventory counts for the canonical BSCS HTML source. */
export const EXPECTED_INVENTORY = {
  parts: 22,
  sections: 45,
  tables: 12,
  playbooks: 9,
  modes: 4,
  spineRows: 12,
  ladderSteps: 10,
  containerFamilies: 7,
  briefs: 4,
  governingRules: 10,
  workedExampleContainers: 8,
} as const;

export type InventoryCounts = {
  [K in keyof typeof EXPECTED_INVENTORY]: number;
};

export const METHODOLOGY_VERSION = "1.0.0";

/** Writable artifact kinds (playbook sequences are reference-only). */
export const ARTIFACT_KINDS = [
  "behavior-specification",
  "decision-unit",
  "state-flip-design-unit",
  "invariant-proposition",
  "operational-spine",
  "future-simulation",
  "value-construction",
  "action-ladder",
  "commercial-transition",
  "state-packet",
  "decision-environment",
  "experiment",
  "state-flip-brief",
  "campaign-brief",
  "container-brief",
  "individual-asset-brief",
] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

/**
 * Derived `artifact:<kind>` → owning numbered section(s) and/or part.
 * Sections 2, 6–8, 21–24, 35–39, 41–44 as applicable.
 * Multiple sectionNumbers are joined into one exact byte span (min start…max end).
 */
export const DERIVED_ARTIFACT_OWNERS: Record<
  ArtifactKind,
  { sectionNumbers?: readonly number[]; partId?: string }
> = {
  "state-flip-design-unit": { sectionNumbers: [2] },
  "behavior-specification": { sectionNumbers: [6] },
  "decision-unit": { sectionNumbers: [7, 8] },
  "invariant-proposition": { sectionNumbers: [21] },
  "operational-spine": {
    partId: "part-viii-the-operational-behavioral-spine",
  },
  "future-simulation": { sectionNumbers: [22] },
  "value-construction": { sectionNumbers: [23] },
  "action-ladder": { sectionNumbers: [24] },
  "commercial-transition": { sectionNumbers: [35] },
  "state-packet": { sectionNumbers: [36] },
  "decision-environment": { sectionNumbers: [37] },
  experiment: { sectionNumbers: [39] },
  "state-flip-brief": { sectionNumbers: [41] },
  "campaign-brief": { sectionNumbers: [42] },
  "container-brief": { sectionNumbers: [43] },
  "individual-asset-brief": { sectionNumbers: [44] },
};

export type ByteSpan = {
  /** Inclusive UTF-8 byte offset into original source bytes. */
  start: number;
  /** Exclusive UTF-8 byte offset into original source bytes. */
  end: number;
  /** Lowercase SHA-256 of bytes[start:end]. */
  sha256: string;
};

export type ManifestNode = {
  id: string;
  kind:
    | "part"
    | "section"
    | "subsection"
    | "table"
    | "playbook"
    | "mode"
    | "spine-row"
    | "ladder-step"
    | "container-family"
    | "brief"
    | "governing-rule"
    | "worked-example-container"
    | "derived-artifact";
  title: string;
  sourceOrder: number;
  parentId: string | null;
  searchText: string;
  span: ByteSpan;
  /** Structured fields extracted from the owning region (kind-specific). */
  content: Record<string, unknown>;
};

export type ArtifactFieldSchema = {
  name: string;
  path: string;
  required: boolean;
  description: string;
};

export type ArtifactSchemaSpec = {
  kind: ArtifactKind;
  title: string;
  /** Owning source section/part id. */
  ownerId: string;
  fields: ArtifactFieldSchema[];
  notes?: string;
};

export type MethodologyManifest = {
  methodologyVersion: string;
  sourceSha256: string;
  /** Alias of sourceSha256 for SDK loadManifest compatibility. */
  sourceHash: string;
  sourceByteLength: number;
  /** Original HTML bytes as unpadded base64url (filesystem-free provenance). */
  sourceBytesBase64Url: string;
  /** Alias of sourceBytesBase64Url for SDK loadManifest compatibility. */
  sourceBase64url: string;
  inventory: InventoryCounts;
  /**
   * Flat search/reference entries (SDK `reference` / `loadManifest` shape).
   * Derived from `nodes` with html/markdown pulled from content.
   */
  entries: Array<{
    id: string;
    title: string;
    order: number;
    searchText: string;
    html: string;
    markdown: string;
    sectionNumbers?: number[];
    kind: string;
  }>;
  nodes: ManifestNode[];
  /** Compiler-owned literal spine rows. */
  spine: Array<{
    step: number;
    title: string;
    stateChangingJob: string;
    mechanism: string;
    howToExecute: string;
    transitionTest: string;
  }>;
  /** Compiler-owned literal ladder steps. */
  ladder: Array<{
    step: number;
    name: string;
    description: string;
  }>;
  artifactSchemas: ArtifactSchemaSpec[];
  derivedArtifacts: Array<{
    kind: ArtifactKind;
    id: string;
    ownerId: string;
    span: ByteSpan;
  }>;
};
