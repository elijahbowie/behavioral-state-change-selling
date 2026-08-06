import { parse, type DefaultTreeAdapterMap } from "parse5";

import { normalizePlainText } from "./excerpt.js";
import {
  attr,
  hasClass,
  isElement,
  plainTextNormalized,
  type Element,
  type Node,
} from "./markdown.js";
import { htmlFragmentToMarkdown } from "./markdown-public.js";
import {
  ARTIFACT_KINDS,
  DERIVED_ARTIFACT_OWNERS,
  EXPECTED_INVENTORY,
  METHODOLOGY_VERSION,
  type ArtifactKind,
  type ArtifactSchemaSpec,
  type ByteSpan,
  type InventoryCounts,
  type ManifestNode,
  type MethodologyManifest,
} from "./types.js";
import {
  Utf16ByteIndex,
  byteSpanHash,
  sha256Hex,
  toBase64Url,
} from "./utf16-index.js";

type Document = DefaultTreeAdapterMap["document"];

export class InventoryError extends Error {
  readonly actual: InventoryCounts;
  readonly expected: typeof EXPECTED_INVENTORY;

  constructor(actual: InventoryCounts) {
    super(
      `Inventory mismatch.\nExpected: ${JSON.stringify(EXPECTED_INVENTORY)}\nActual:   ${JSON.stringify(actual)}`,
    );
    this.name = "InventoryError";
    this.actual = actual;
    this.expected = EXPECTED_INVENTORY;
  }
}

export type CompileOptions = {
  /** When false, skip inventory assertion (tests only). Default true. */
  assertInventory?: boolean;
};

type LocatedElement = Element & {
  sourceCodeLocation?: {
    startOffset: number;
    endOffset: number;
    startTag?: { startOffset: number; endOffset: number };
    endTag?: { startOffset: number; endOffset: number };
  };
};

function asLocated(el: Element): LocatedElement {
  return el as LocatedElement;
}

function findContentArticle(doc: Document): Element {
  const article = walkFind(
    doc,
    (el) => el.tagName === "article" && hasClass(el, "content"),
  );
  if (!article) {
    throw new Error('Could not find <article class="content"> in source HTML');
  }
  return article;
}

function walkFind(
  root: Node | Document,
  pred: (el: Element) => boolean,
): Element | null {
  if (isElement(root as Node) && pred(root as Element)) return root as Element;
  const children =
    "childNodes" in root ? (root as Document | Element).childNodes : [];
  for (const child of children) {
    const found = walkFind(child, pred);
    if (found) return found;
  }
  return null;
}

function collectElements(
  root: Element,
  pred: (el: Element) => boolean,
): Element[] {
  const out: Element[] = [];
  const visit = (node: Node): void => {
    if (!isElement(node)) return;
    if (pred(node)) out.push(node);
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return out;
}

function headingLevel(el: Element): number | null {
  const m = /^h([1-6])$/iu.exec(el.tagName);
  return m ? Number(m[1]) : null;
}

/**
 * Region for a heading = from heading startTag through the byte before the next
 * same-or-higher-level heading within the content article (or article end).
 */
function regionEndUtf16(
  article: Element,
  heading: Element,
  allHeadings: Element[],
): number {
  const loc = asLocated(heading).sourceCodeLocation;
  if (!loc) throw new Error(`Missing location for heading ${attr(heading, "id")}`);
  const level = headingLevel(heading);
  if (level === null) throw new Error(`Not a heading: ${heading.tagName}`);

  const start = loc.startOffset;
  let end = asLocated(article).sourceCodeLocation?.endOffset;
  if (end === undefined) {
    throw new Error("Article missing source location");
  }

  for (const other of allHeadings) {
    const otherLoc = asLocated(other).sourceCodeLocation;
    if (!otherLoc) continue;
    if (otherLoc.startOffset <= start) continue;
    const otherLevel = headingLevel(other);
    if (otherLevel !== null && otherLevel <= level) {
      end = otherLoc.startOffset;
      break;
    }
  }
  return end;
}

function makeSpan(
  index: Utf16ByteIndex,
  bytes: Uint8Array,
  utf16Start: number,
  utf16End: number,
): ByteSpan {
  const { start, end } = index.span(utf16Start, utf16End);
  return byteSpanHash(bytes, start, end);
}

function titleOf(el: Element): string {
  return plainTextNormalized(el);
}

function sectionNumberFromId(id: string): number | null {
  const m = /^(\d+)-/u.exec(id);
  return m ? Number(m[1]) : null;
}

function playbookIds(): Set<string> {
  // Sections 11–19
  return new Set(
    [
      "11-unaware-self-recognizing",
      "12-unconcerned-prioritized",
      "13-misattributing-updated-causal-model",
      "14-unconvinced-confident-enough-to-proceed",
      "15-uncertain-risk-acceptable",
      "16-constrained-enabled",
      "17-uncoordinated-aligned",
      "18-unprompted-acting",
      "19-unreinforced-adopted",
    ],
  );
}

function containerFamilyIds(): Set<string> {
  return new Set([
    "27-live-room",
    "28-virtual-live",
    "29-multi-session",
    "30-asynchronous-and-recorded",
    "31-hybrid",
    "32-embedded",
    "33-interactive-decision-containers",
  ]);
}

function briefIds(): Set<string> {
  return new Set([
    "41-the-state-flip-brief",
    "42-the-complete-campaign-brief",
    "43-the-container-design-brief",
    "44-the-individual-asset-brief",
  ]);
}

function modeIds(): Set<string> {
  return new Set(["activate", "update", "enable", "reinforce"]);
}

function tableRows(table: Element): string[][] {
  const rows: string[][] = [];
  const visit = (node: Node): void => {
    if (!isElement(node)) return;
    if (node.tagName === "tr") {
      const cells = node.childNodes
        .filter(
          (n): n is Element =>
            isElement(n) && (n.tagName === "th" || n.tagName === "td"),
        )
        .map((c) => plainTextNormalized(c));
      if (cells.length) rows.push(cells);
      return;
    }
    for (const child of node.childNodes) visit(child);
  };
  visit(table);
  return rows;
}

function extractSpine(partEl: Element, regionNodes: Element[]): MethodologyManifest["spine"] {
  const table = collectElements(
    // Prefer walking from part heading's following siblings via a synthetic wrapper:
    // use the first table under the part region by scanning from part in article.
    partEl.parentNode && isElement(partEl.parentNode)
      ? partEl.parentNode
      : partEl,
    (el) => el.tagName === "table",
  ).find((t) => {
    const loc = asLocated(t).sourceCodeLocation;
    const partLoc = asLocated(partEl).sourceCodeLocation;
    if (!loc || !partLoc) return false;
    // First table after this part heading and before next part — approximate via regionNodes
    return true;
  });

  // More precise: find table whose start is after part and before next part-level heading in regionNodes
  void regionNodes;
  const contentParent = partEl.parentNode;
  if (!contentParent || !isElement(contentParent)) {
    throw new Error("Spine part missing parent");
  }

  const partLoc = asLocated(partEl).sourceCodeLocation!;
  const nextPart = collectElements(contentParent, (el) =>
    hasClass(el, "part-heading"),
  ).find((el) => {
    const loc = asLocated(el).sourceCodeLocation;
    return loc !== undefined && loc.startOffset > partLoc.startOffset;
  });
  const end = nextPart
    ? asLocated(nextPart).sourceCodeLocation!.startOffset
    : asLocated(contentParent).sourceCodeLocation!.endOffset;

  const tables = collectElements(contentParent, (el) => el.tagName === "table").filter(
    (t) => {
      const loc = asLocated(t).sourceCodeLocation;
      return (
        loc !== undefined &&
        loc.startOffset > partLoc.startOffset &&
        loc.startOffset < end
      );
    },
  );
  const spineTable = tables[0];
  if (!spineTable) throw new Error("Operational spine table not found");

  const rows = tableRows(spineTable).slice(1); // skip header
  return rows.map((cells, i) => {
    const stepTitle = (cells[0] ?? "").replace(/^\d+\.\s*/u, "");
    return {
      step: i + 1,
      title: stepTitle.replace(/\*\*/gu, "").trim() || stepTitle,
      stateChangingJob: cells[1] ?? "",
      mechanism: cells[2] ?? "",
      howToExecute: cells[3] ?? "",
      transitionTest: cells[4] ?? "",
    };
  });
}

function extractLadder(sectionEl: Element, article: Element): MethodologyManifest["ladder"] {
  const sectionLoc = asLocated(sectionEl).sourceCodeLocation!;
  const allHeadings = collectElements(article, (el) => headingLevel(el) !== null);
  const end = regionEndUtf16(article, sectionEl, allHeadings);

  // Find first <ol> in the region
  const ols = collectElements(article, (el) => el.tagName === "ol").filter((ol) => {
    const loc = asLocated(ol).sourceCodeLocation;
    return (
      loc !== undefined &&
      loc.startOffset > sectionLoc.startOffset &&
      loc.startOffset < end
    );
  });
  const ol = ols[0];
  if (!ol) throw new Error("Action ladder <ol> not found");

  const items = ol.childNodes.filter(
    (n): n is Element => isElement(n) && n.tagName === "li",
  );
  return items.map((li, i) => {
    const text = plainTextNormalized(li);
    const m = /^(.+?)\s*[—–-]\s*(.+)$/u.exec(text);
    return {
      step: i + 1,
      name: (m?.[1] ?? text).trim(),
      description: (m?.[2] ?? "").trim(),
    };
  });
}

function extractGoverningRules(article: Element): Element[] {
  // After "The governing rules are:" collect following blockquote.callout siblings until article end / non-callout break.
  const paragraphs = collectElements(article, (el) => el.tagName === "p");
  const marker = paragraphs.find(
    (p) => plainTextNormalized(p) === "The governing rules are:",
  );
  if (!marker || !marker.parentNode || !isElement(marker.parentNode)) {
    throw new Error('Could not find "The governing rules are:" marker');
  }
  const parent = marker.parentNode;
  const idx = parent.childNodes.indexOf(marker);
  const rules: Element[] = [];
  for (let i = idx + 1; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i]!;
    if (!isElement(node)) continue;
    if (node.tagName === "blockquote" && hasClass(node, "callout")) {
      rules.push(node);
      continue;
    }
    // Stop at next structural heading
    if (headingLevel(node) !== null) break;
  }
  return rules;
}

type DerivedOwnerResolved = {
  ownerId: string;
  parentId: string;
  sectionNumbers: number[];
  span: ByteSpan;
  html: string;
  markdown: string;
  searchText: string;
};

/**
 * Resolve owning section(s)/part for a derived artifact kind and join their
 * exact source spans (no invented content).
 */
function resolveDerivedOwner(
  kind: ArtifactKind,
  sectionByNumber: Map<number, ManifestNode>,
  partById: Map<string, ManifestNode>,
  sourceBytes: Uint8Array,
): DerivedOwnerResolved | null {
  const ref = DERIVED_ARTIFACT_OWNERS[kind];
  const owners: ManifestNode[] = [];

  if (ref.partId) {
    const part = partById.get(ref.partId);
    if (!part) return null;
    owners.push(part);
  }
  if (ref.sectionNumbers) {
    for (const num of ref.sectionNumbers) {
      const section = sectionByNumber.get(num);
      if (!section) return null;
      owners.push(section);
    }
  }
  if (!owners.length) return null;

  const start = Math.min(...owners.map((o) => o.span.start));
  const end = Math.max(...owners.map((o) => o.span.end));
  const span = byteSpanHash(sourceBytes, start, end);
  const html = Buffer.from(sourceBytes.subarray(start, end)).toString("utf8");
  const markdown = htmlFragmentToMarkdown(html);
  const searchText = normalizePlainText(
    html
      .replace(/<script[\s\S]*?<\/script>/giu, " ")
      .replace(/<style[\s\S]*?<\/style>/giu, " ")
      .replace(/<[^>]+>/gu, " "),
  );
  const primary = owners[0]!;
  const sectionNumbers = (ref.sectionNumbers ?? []).slice();

  return {
    ownerId: primary.id,
    parentId: primary.id,
    sectionNumbers,
    span,
    html,
    markdown,
    searchText,
  };
}

function buildArtifactSchemas(
  sectionByNumber: Map<number, ManifestNode>,
  partById: Map<string, ManifestNode>,
): ArtifactSchemaSpec[] {
  const owner = (kind: ArtifactKind): ManifestNode => {
    const ref = DERIVED_ARTIFACT_OWNERS[kind];
    if (ref.sectionNumbers?.length) {
      const n = sectionByNumber.get(ref.sectionNumbers[0]!);
      if (!n) {
        throw new Error(
          `Missing section ${ref.sectionNumbers[0]} for ${kind}`,
        );
      }
      return n;
    }
    if (ref.partId) {
      const n = partById.get(ref.partId);
      if (!n) throw new Error(`Missing part ${ref.partId} for ${kind}`);
      return n;
    }
    throw new Error(`No owner for ${kind}`);
  };

  const field = (
    name: string,
    path: string,
    required: boolean,
    description: string,
  ) => ({ name, path, required, description });

  const specs: ArtifactSchemaSpec[] = [
    {
      kind: "behavior-specification",
      title: "Behavior specification",
      ownerId: owner("behavior-specification").id,
      fields: [
        field("personOrGroup", "personOrGroup", true, "Person or decision group"),
        field("situation", "situation", true, "Triggering situation"),
        field("statusQuoBehavior", "statusQuoBehavior", true, "Current behavior"),
        field(
          "observableNextAction",
          "observableNextAction",
          true,
          "Exactly one observable next action",
        ),
        field("contextTimeframe", "contextTimeframe", true, "Context / timeframe"),
        field(
          "immediatePayoff",
          "immediatePayoff",
          true,
          "Immediate feedback / progress / benefit",
        ),
      ],
      notes: "Exactly one observable next action.",
    },
    {
      kind: "decision-unit",
      title: "Decision unit",
      ownerId: owner("decision-unit").id,
      fields: [
        field(
          "members",
          "members",
          true,
          "1–50 {role, requiredStateChange} members; role is open text",
        ),
      ],
    },
    {
      kind: "state-flip-design-unit",
      title: "State-flip design unit",
      ownerId: owner("state-flip-design-unit").id,
      fields: [
        field("currentStateSignature", "currentStateSignature", true, "Current-state signature"),
        field("targetStateDefinition", "targetStateDefinition", true, "Target-state definition"),
        field("blockingMechanism", "blockingMechanism", true, "Blocking mechanism"),
        field("stateFlipMechanism", "stateFlipMechanism", true, "State-flip mechanism"),
        field("intervention", "intervention", true, "Intervention"),
        field("transitionTest", "transitionTest", true, "Transition test"),
        field("routingRule", "routingRule", true, "Routing rule"),
      ],
    },
    {
      kind: "invariant-proposition",
      title: "Invariant behavioral proposition",
      ownerId: owner("invariant-proposition").id,
      fields: [
        field("personOrGroup", "personOrGroup", true, "Person or decision group"),
        field("situation", "situation", true, "Situation"),
        field("observableProblem", "observableProblem", true, "Observable problem"),
        field("causalMechanism", "causalMechanism", true, "Causal mechanism"),
        field("maintainingMechanism", "maintainingMechanism", true, "Maintaining mechanism"),
        field("incompleteExplanation", "incompleteExplanation", true, "Common incomplete explanation"),
        field("controllableMechanism", "controllableMechanism", true, "Controllable mechanism"),
        field("method", "method", true, "Method"),
        field("outcome", "outcome", true, "Expected outcome"),
        field("conditions", "conditions", true, "Conditions"),
        field("completeExchange", "completeExchange", true, "Complete exchange"),
        field("nextAction", "nextAction", true, "Next action"),
      ],
    },
    {
      kind: "operational-spine",
      title: "Operational behavioral spine",
      ownerId: owner("operational-spine").id,
      fields: [
        field("rows", "rows", true, "Compiler-owned literal 12-row tuple; callers cannot replace"),
      ],
      notes: "Compiler-owned. Callers cannot replace canonical source content.",
    },
    {
      kind: "future-simulation",
      title: "Future simulation",
      ownerId: owner("future-simulation").id,
      fields: [
        field("currentWorkflow", "currentWorkflow", true, "Current workflow"),
        field("interventionPoint", "interventionPoint", true, "Intervention point"),
        field("firstUse", "firstUse", true, "First use"),
        field("immediateOutput", "immediateOutput", true, "Immediate output"),
        field("downstreamConsequence", "downstreamConsequence", true, "Downstream consequence"),
        field("remainingConstraints", "remainingConstraints", true, "Remaining effort/constraint"),
        field("firstSuccessMarker", "firstSuccessMarker", true, "First-success marker"),
        field("effortTradeoffs", "effortTradeoffs", true, "Effort and tradeoffs"),
      ],
    },
    {
      kind: "value-construction",
      title: "Value construction",
      ownerId: owner("value-construction").id,
      fields: [
        field("valuedOutcome", "valuedOutcome", true, "Valued outcome"),
        field("statusQuoCostsAdvantages", "statusQuoCostsAdvantages", true, "Status-quo costs/advantages"),
        field("benefitDimensions", "benefitDimensions", true, "Six benefit dimensions"),
        field("completeExchange", "completeExchange", true, "Complete exchange"),
        field("comparableOptions", "comparableOptions", true, "2–50 comparable options"),
        field("buyerCalculationMethod", "buyerCalculationMethod", true, "Buyer calculation/ranking method"),
      ],
    },
    {
      kind: "action-ladder",
      title: "Action ladder",
      ownerId: owner("action-ladder").id,
      fields: [
        field("steps", "steps", true, "Compiler-owned literal 10-row tuple Orient→Advocate"),
      ],
      notes: "Compiler-owned.",
    },
    {
      kind: "commercial-transition",
      title: "Commercial transition",
      ownerId: owner("commercial-transition").id,
      fields: [
        field("diagnosedPattern", "diagnosedPattern", true, "Diagnosed pattern"),
        field("mechanism", "mechanism", true, "Mechanism"),
        field("implementationGap", "implementationGap", true, "Implementation gap"),
        field("offerVehicle", "offerVehicle", true, "Offer vehicle"),
        field("componentToBarrierMappings", "componentToBarrierMappings", true, "Component-to-barrier mappings"),
        field("fitNonFit", "fitNonFit", true, "Fit / non-fit"),
        field("exchange", "exchange", true, "Seven-part exchange"),
        field("nextAction", "nextAction", true, "Next action"),
      ],
    },
    {
      kind: "state-packet",
      title: "State packet",
      ownerId: owner("state-packet").id,
      fields: [
        field("recognized", "recognized", false, "What was recognized (recommended)"),
        field("modelAcceptedOrTested", "modelAcceptedOrTested", false, "Model accepted/tested"),
        field("evidenceObserved", "evidenceObserved", false, "Evidence observed"),
        field("actionCompleted", "actionCompleted", false, "Action completed"),
        field("remainingBarrier", "remainingBarrier", false, "Remaining barrier"),
        field("nextContainerJob", "nextContainerJob", false, "Next-container job"),
        field("nextContainerRef", "nextContainerRef", false, "Optional next-container reference"),
      ],
      notes: "Six-field packet is source-recommended, not universally mandatory.",
    },
    {
      kind: "decision-environment",
      title: "Decision environment",
      ownerId: owner("decision-environment").id,
      fields: [
        field("answers", "answers", true, "Answers to all twelve source questions"),
      ],
    },
    {
      kind: "experiment",
      title: "Behavioral experiment",
      ownerId: owner("experiment").id,
      fields: [
        field("audience", "audience", true, "Audience"),
        field("targetBehavior", "targetBehavior", true, "Target behavior"),
        field("blockingStateMechanism", "blockingStateMechanism", true, "Blocking state/mechanism"),
        field("interventionMechanism", "interventionMechanism", true, "Intervention mechanism"),
        field("intervention", "intervention", true, "Intervention"),
        field("proximalMeasure", "proximalMeasure", true, "Proximal measure"),
        field("commercialOutcome", "commercialOutcome", true, "Commercial outcome"),
        field("tests", "tests", true, "Five ordered tests"),
      ],
    },
    {
      kind: "state-flip-brief",
      title: "State-flip brief",
      ownerId: owner("state-flip-brief").id,
      fields: [
        field("fields", "fields", true, "Ten source fields"),
        field("containerRef", "containerRef", false, "Optional container reference"),
      ],
    },
    {
      kind: "campaign-brief",
      title: "Complete campaign brief",
      ownerId: owner("campaign-brief").id,
      fields: [
        field("placeholders", "placeholders", true, "All source placeholders"),
        field(
          "causalModelUpdating",
          "causalModelUpdating",
          true,
          "required with fields, or not-applicable",
        ),
      ],
    },
    {
      kind: "container-brief",
      title: "Container design brief",
      ownerId: owner("container-brief").id,
      fields: [
        field("fields", "fields", true, "Fourteen source fields"),
        field("typedRefs", "typedRefs", false, "Typed optional references"),
      ],
      notes: "Every container has exactly one primary state transition.",
    },
    {
      kind: "individual-asset-brief",
      title: "Individual asset brief",
      ownerId: owner("individual-asset-brief").id,
      fields: [
        field("audienceBlocker", "audienceBlocker", true, "Audience / blocker"),
        field("currentState", "currentState", true, "Current state"),
        field("targetState", "targetState", true, "Target state"),
        field("mechanism", "mechanism", true, "Mechanism"),
        field("execution", "execution", true, "Execution"),
        field("proof", "proof", true, "Proof"),
        field("action", "action", true, "Exactly one behavior"),
        field("handoff", "handoff", true, "Handoff"),
        field("measurement", "measurement", true, "Measurement"),
      ],
      notes: "An individual asset requests exactly one behavior.",
    },
  ];

  // Ensure all 16 kinds present
  const kinds = new Set(specs.map((s) => s.kind));
  for (const k of ARTIFACT_KINDS) {
    if (!kinds.has(k)) throw new Error(`Missing artifact schema for ${k}`);
  }
  return specs;
}

export function compileMethodology(
  sourceBytes: Uint8Array,
  options: CompileOptions = {},
): MethodologyManifest {
  const assertInventory = options.assertInventory !== false;
  const sourceSha256 = sha256Hex(sourceBytes);
  const sourceBytesBase64Url = toBase64Url(sourceBytes);
  const index = new Utf16ByteIndex(sourceBytes);
  const html = Buffer.from(sourceBytes).toString("utf8");

  if (index.utf16Length !== html.length) {
    throw new Error(
      `UTF-16 length mismatch: index=${index.utf16Length} string=${html.length}`,
    );
  }

  const doc = parse(html, { sourceCodeLocationInfo: true }) as Document;
  const article = findContentArticle(doc);
  const articleLoc = asLocated(article).sourceCodeLocation;
  if (!articleLoc) throw new Error("article.content missing location");

  const partHeadings = collectElements(article, (el) => hasClass(el, "part-heading"));
  const sectionHeadings = collectElements(article, (el) =>
    hasClass(el, "section-heading"),
  );
  const allHeadings = collectElements(article, (el) => headingLevel(el) !== null);
  const tables = collectElements(article, (el) => el.tagName === "table");

  const nodes: ManifestNode[] = [];
  let order = 0;
  const sectionByNumber = new Map<number, ManifestNode>();
  const partById = new Map<string, ManifestNode>();

  const pushNode = (node: ManifestNode): void => {
    nodes.push(node);
  };

  // Parts
  for (const el of partHeadings) {
    const id = attr(el, "id");
    if (!id) throw new Error("part-heading missing id");
    const loc = asLocated(el).sourceCodeLocation!;
    const end = regionEndUtf16(article, el, allHeadings);
    const span = makeSpan(index, sourceBytes, loc.startOffset, end);
    const title = titleOf(el);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    const node: ManifestNode = {
      id,
      kind: "part",
      title,
      sourceOrder: order++,
      parentId: null,
      searchText: normalizePlainText(
        htmlSlice
          .replace(/<script[\s\S]*?<\/script>/giu, " ")
          .replace(/<style[\s\S]*?<\/style>/giu, " ")
          .replace(/<[^>]+>/gu, " "),
      ),
      span,
      content: {
        title,
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
      },
    };
    pushNode(node);
    partById.set(id, node);
  }

  // Sections
  const playbookIdSet = playbookIds();
  const familyIdSet = containerFamilyIds();
  const briefIdSet = briefIds();

  for (const el of sectionHeadings) {
    const id = attr(el, "id");
    if (!id) throw new Error("section-heading missing id");
    const loc = asLocated(el).sourceCodeLocation!;
    const end = regionEndUtf16(article, el, allHeadings);
    const span = makeSpan(index, sourceBytes, loc.startOffset, end);
    const title = titleOf(el);
    const num = sectionNumberFromId(id);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    const parentPart = [...partById.values()]
      .filter((p) => p.span.start <= span.start && p.span.end >= span.end)
      .sort((a, b) => b.span.start - a.span.start)[0];

    let kind: ManifestNode["kind"] = "section";
    if (playbookIdSet.has(id)) kind = "playbook";
    else if (familyIdSet.has(id)) kind = "container-family";
    else if (briefIdSet.has(id)) kind = "brief";

    const node: ManifestNode = {
      id,
      kind,
      title,
      sourceOrder: order++,
      parentId: parentPart?.id ?? null,
      searchText: normalizePlainText(
        htmlSlice.replace(/<script[\s\S]*?<\/script>/giu, " ").replace(/<style[\s\S]*?<\/style>/giu, " ").replace(/<[^>]+>/gu, " "),
      ),
      span,
      content: {
        title,
        sectionNumber: num,
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
        // Playbook sequences remain reference content only
        ...(kind === "playbook"
          ? { referenceOnly: true, writableArtifactKind: null }
          : {}),
      },
    };
    pushNode(node);
    if (num !== null) sectionByNumber.set(num, node);
  }

  // Tables
  let tableIndex = 0;
  for (const el of tables) {
    const loc = asLocated(el).sourceCodeLocation!;
    const span = makeSpan(index, sourceBytes, loc.startOffset, loc.endOffset);
    const rows = tableRows(el);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    const id = `table-${tableIndex + 1}`;
    pushNode({
      id,
      kind: "table",
      title: rows[0]?.join(" | ") ?? id,
      sourceOrder: order++,
      parentId: null,
      searchText: normalizePlainText(rows.flat().join(" ")),
      span,
      content: {
        rows,
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
      },
    });
    tableIndex++;
  }

  // Modes (subsections under section 20)
  const modeIdSet = modeIds();
  const modeEls = collectElements(article, (el) => {
    const id = attr(el, "id");
    return id !== undefined && modeIdSet.has(id) && hasClass(el, "subsection-heading");
  });
  for (const el of modeEls) {
    const id = attr(el, "id")!;
    const loc = asLocated(el).sourceCodeLocation!;
    const end = regionEndUtf16(article, el, allHeadings);
    const span = makeSpan(index, sourceBytes, loc.startOffset, end);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    pushNode({
      id: `mode-${id}`,
      kind: "mode",
      title: titleOf(el),
      sourceOrder: order++,
      parentId: "20-the-four-intervention-modes",
      searchText: normalizePlainText(
        htmlSlice.replace(/<[^>]+>/gu, " "),
      ),
      span,
      content: {
        modeId: id,
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
      },
    });
  }

  // Spine rows (skip when Part VIII absent — fixture / mutation tests)
  const spinePart = partById.get("part-viii-the-operational-behavioral-spine");
  const spinePartEl = partHeadings.find(
    (el) => attr(el, "id") === "part-viii-the-operational-behavioral-spine",
  );
  const spine: MethodologyManifest["spine"] =
    spinePart && spinePartEl ? extractSpine(spinePartEl, partHeadings) : [];
  if (spinePart) {
    for (const row of spine) {
      pushNode({
        id: `spine-row-${row.step}`,
        kind: "spine-row",
        title: row.title,
        sourceOrder: order++,
        parentId: spinePart.id,
        searchText: normalizePlainText(
          [
            row.title,
            row.stateChangingJob,
            row.mechanism,
            row.howToExecute,
            row.transitionTest,
          ].join(" "),
        ),
        span: spinePart.span,
        content: { ...row, compilerOwned: true },
      });
    }
  }

  // Ladder steps
  const ladderSection = sectionHeadings.find(
    (el) => attr(el, "id") === "24-match-the-request-to-the-state",
  );
  const ladder: MethodologyManifest["ladder"] = ladderSection
    ? extractLadder(ladderSection, article)
    : [];
  const ladderNode = sectionByNumber.get(24);
  for (const step of ladder) {
    pushNode({
      id: `ladder-step-${step.step}`,
      kind: "ladder-step",
      title: step.name,
      sourceOrder: order++,
      parentId: ladderNode?.id ?? null,
      searchText: normalizePlainText(`${step.name} ${step.description}`),
      span: ladderNode?.span ?? spinePart?.span ?? {
        start: 0,
        end: 0,
        sha256: sha256Hex(new Uint8Array()),
      },
      content: { ...step, compilerOwned: true },
    });
  }

  // Governing rules
  let ruleEls: Element[] = [];
  try {
    ruleEls = extractGoverningRules(article);
  } catch {
    ruleEls = [];
  }
  let ruleIndex = 0;
  for (const el of ruleEls) {
    ruleIndex++;
    const loc = asLocated(el).sourceCodeLocation!;
    const span = makeSpan(index, sourceBytes, loc.startOffset, loc.endOffset);
    const title = plainTextNormalized(el);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    pushNode({
      id: `governing-rule-${ruleIndex}`,
      kind: "governing-rule",
      title,
      sourceOrder: order++,
      parentId: "part-xxii-the-complete-methodology-in-one-statement",
      searchText: title,
      span,
      content: {
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
      },
    });
  }

  // Worked-example containers
  const worked = collectElements(article, (el) => {
    const id = attr(el, "id");
    return (
      id !== undefined &&
      /^container-\d+-/u.test(id) &&
      hasClass(el, "subsection-heading")
    );
  });
  for (const el of worked) {
    const id = attr(el, "id")!;
    const loc = asLocated(el).sourceCodeLocation!;
    const end = regionEndUtf16(article, el, allHeadings);
    const span = makeSpan(index, sourceBytes, loc.startOffset, end);
    const htmlSlice = Buffer.from(
      sourceBytes.subarray(span.start, span.end),
    ).toString("utf8");
    pushNode({
      id,
      kind: "worked-example-container",
      title: titleOf(el),
      sourceOrder: order++,
      parentId: "45-project-delivery-improvement-offer",
      searchText: normalizePlainText(htmlSlice.replace(/<[^>]+>/gu, " ")),
      span,
      content: {
        html: htmlSlice,
        markdown: htmlFragmentToMarkdown(htmlSlice),
      },
    });
  }

  // Derived artifacts (only when owners exist)
  const artifactSchemas =
    sectionByNumber.size > 0 && partById.size > 0
      ? (() => {
          try {
            return buildArtifactSchemas(sectionByNumber, partById);
          } catch {
            return [] as ArtifactSchemaSpec[];
          }
        })()
      : [];
  const derivedArtifacts: MethodologyManifest["derivedArtifacts"] = [];
  for (const kind of ARTIFACT_KINDS) {
    const resolved = resolveDerivedOwner(
      kind,
      sectionByNumber,
      partById,
      sourceBytes,
    );
    if (!resolved) continue;
    const id = `artifact:${kind}`;
    derivedArtifacts.push({
      kind,
      id,
      ownerId: resolved.ownerId,
      span: resolved.span,
    });
    pushNode({
      id,
      kind: "derived-artifact",
      title: kind,
      sourceOrder: order++,
      parentId: resolved.parentId,
      searchText: resolved.searchText,
      span: resolved.span,
      content: {
        artifactKind: kind,
        ownerId: resolved.ownerId,
        ownerSectionNumbers: resolved.sectionNumbers,
        referenceOnly: false,
        html: resolved.html,
        markdown: resolved.markdown,
      },
    });
  }

  const inventory: InventoryCounts = {
    parts: nodes.filter((n) => n.kind === "part").length,
    sections: sectionHeadings.length,
    tables: tables.length,
    playbooks: nodes.filter((n) => n.kind === "playbook").length,
    modes: nodes.filter((n) => n.kind === "mode").length,
    spineRows: spine.length,
    ladderSteps: ladder.length,
    containerFamilies: nodes.filter((n) => n.kind === "container-family").length,
    briefs: nodes.filter((n) => n.kind === "brief").length,
    governingRules: nodes.filter((n) => n.kind === "governing-rule").length,
    workedExampleContainers: nodes.filter(
      (n) => n.kind === "worked-example-container",
    ).length,
  };

  if (assertInventory) {
    if (artifactSchemas.length !== 16 || derivedArtifacts.length !== 16) {
      throw new Error(
        `Expected 16 artifact schemas/derived entries; got schemas=${artifactSchemas.length} derived=${derivedArtifacts.length}`,
      );
    }
    for (const key of Object.keys(EXPECTED_INVENTORY) as (keyof InventoryCounts)[]) {
      if (inventory[key] !== EXPECTED_INVENTORY[key]) {
        throw new InventoryError(inventory);
      }
    }
  }

  return {
    methodologyVersion: METHODOLOGY_VERSION,
    sourceSha256,
    sourceHash: sourceSha256,
    sourceByteLength: sourceBytes.length,
    sourceBytesBase64Url,
    sourceBase64url: sourceBytesBase64Url,
    inventory,
    entries: nodes.map((n) => {
      const sectionNumbers: number[] = [];
      const owned = n.content["ownerSectionNumbers"];
      if (Array.isArray(owned)) {
        for (const v of owned) {
          if (typeof v === "number") sectionNumbers.push(v);
        }
      } else {
        const num =
          typeof n.content["sectionNumber"] === "number"
            ? (n.content["sectionNumber"] as number)
            : sectionNumberFromId(n.id);
        if (num !== null && num !== undefined) sectionNumbers.push(num);
      }
      const entry: MethodologyManifest["entries"][number] = {
        id: n.id,
        title: n.title,
        order: n.sourceOrder,
        searchText: n.searchText,
        html:
          typeof n.content["html"] === "string" ? (n.content["html"] as string) : "",
        markdown:
          typeof n.content["markdown"] === "string"
            ? (n.content["markdown"] as string)
            : "",
        kind: n.kind,
      };
      if (sectionNumbers.length > 0) {
        entry.sectionNumbers = sectionNumbers;
      }
      return entry;
    }),
    nodes,
    spine,
    ladder,
    artifactSchemas,
    derivedArtifacts,
  };
}
