import type { DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type TextNode = DefaultTreeAdapterMap["textNode"];

function isElement(node: Node): node is Element {
  return node.nodeName !== "#text" && node.nodeName !== "#comment" && "tagName" in node;
}

function isText(node: Node): node is TextNode {
  return node.nodeName === "#text";
}

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}

function classList(el: Element): string[] {
  return (attr(el, "class") ?? "").split(/\s+/u).filter(Boolean);
}

function hasClass(el: Element, name: string): boolean {
  return classList(el).includes(name);
}

/**
 * Convert an HTML element subtree to canonical Markdown.
 * Preserves headings, paragraphs, nested lists, blockquotes, GFM tables,
 * emphasis, inline code, links, `<br>` hard breaks, LF endings, one terminal newline.
 */
export function elementToMarkdown(root: Element): string {
  const parts: string[] = [];
  for (const child of root.childNodes) {
    parts.push(renderBlock(child, 0));
  }
  let md = parts.join("").replace(/\n{3,}/gu, "\n\n");
  if (!md.endsWith("\n")) {
    md += "\n";
  }
  return md;
}

function renderBlock(node: Node, listDepth: number): string {
  if (isText(node)) {
    const t = node.value.replace(/\s+/gu, " ");
    return t.trim() ? t : "";
  }
  if (!isElement(node)) {
    return "";
  }

  const tag = node.tagName.toLowerCase();

  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const level = Number(tag[1]);
      return `${"#".repeat(level)} ${inlineChildren(node).trim()}\n\n`;
    }
    case "p":
      return `${inlineChildren(node).trim()}\n\n`;
    case "blockquote": {
      const inner = node.childNodes
        .map((c) => renderBlock(c, listDepth))
        .join("")
        .trimEnd();
      const quoted = inner
        .split("\n")
        .map((line) => (line.length ? `> ${line}` : ">"))
        .join("\n");
      return `${quoted}\n\n`;
    }
    case "ul":
      return `${renderList(node, false, listDepth)}\n`;
    case "ol":
      return `${renderList(node, true, listDepth)}\n`;
    case "table":
      return `${renderTable(node)}\n\n`;
    case "div":
    case "section":
    case "article":
    case "main":
    case "aside":
    case "header":
    case "footer":
    case "nav":
    case "span":
      return node.childNodes.map((c) => renderBlock(c, listDepth)).join("");
    case "br":
      return "  \n";
    case "hr":
      return "---\n\n";
    case "pre":
      return `\`\`\`\n${plainText(node)}\n\`\`\`\n\n`;
    case "script":
    case "style":
      return "";
    default:
      return node.childNodes.map((c) => renderBlock(c, listDepth)).join("");
  }
}

function renderList(el: Element, ordered: boolean, depth: number): string {
  const indent = "  ".repeat(depth);
  const items = el.childNodes.filter(
    (n): n is Element => isElement(n) && n.tagName.toLowerCase() === "li",
  );
  return items
    .map((li, i) => {
      const marker = ordered ? `${i + 1}.` : "-";
      const blocks = li.childNodes.map((c) => {
        if (isElement(c) && (c.tagName === "ul" || c.tagName === "ol")) {
          return renderList(c, c.tagName === "ol", depth + 1);
        }
        if (isElement(c) && c.tagName === "p") {
          return inlineChildren(c).trim();
        }
        if (isText(c)) {
          return c.value.replace(/\s+/gu, " ").trim();
        }
        if (isElement(c)) {
          return inlineChildren(c).trim();
        }
        return "";
      });
      const body = blocks.filter(Boolean).join("\n");
      const lines = body.split("\n");
      const first = `${indent}${marker} ${lines[0] ?? ""}`;
      const rest = lines
        .slice(1)
        .map((line) => (line.startsWith("  ") || line.startsWith("-") || /^\d+\./u.test(line) ? line : `${indent}  ${line}`))
        .join("\n");
      return rest ? `${first}\n${rest}` : first;
    })
    .join("\n");
}

function renderTable(table: Element): string {
  const rows: string[][] = [];
  const walk = (node: Node): void => {
    if (!isElement(node)) return;
    if (node.tagName === "tr") {
      const cells = node.childNodes
        .filter((n): n is Element => isElement(n) && (n.tagName === "th" || n.tagName === "td"))
        .map((c) => inlineChildren(c).trim().replace(/\|/gu, "\\|"));
      if (cells.length) rows.push(cells);
      return;
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(table);
  if (!rows.length) return "";

  const width = Math.max(...rows.map((r) => r.length));
  const norm = rows.map((r) => {
    const copy = [...r];
    while (copy.length < width) copy.push("");
    return copy;
  });
  const header = norm[0]!;
  const sep = header.map(() => "---");
  const body = norm.slice(1);
  const fmt = (r: string[]) => `| ${r.join(" | ")} |`;
  return [fmt(header), fmt(sep), ...body.map(fmt)].join("\n");
}

function inlineChildren(el: Element): string {
  return el.childNodes.map(inlineNode).join("");
}

function inlineNode(node: Node): string {
  if (isText(node)) {
    return node.value.replace(/\s+/gu, " ");
  }
  if (!isElement(node)) return "";
  const tag = node.tagName.toLowerCase();
  switch (tag) {
    case "strong":
    case "b":
      return `**${inlineChildren(node)}**`;
    case "em":
    case "i":
      return `*${inlineChildren(node)}*`;
    case "code":
      return `\`${plainText(node)}\``;
    case "a": {
      const href = attr(node, "href") ?? "";
      return `[${inlineChildren(node)}](${href})`;
    }
    case "br":
      return "  \n";
    case "span":
    case "abbr":
      return inlineChildren(node);
    default:
      return inlineChildren(node);
  }
}

export function plainText(node: Node): string {
  if (isText(node)) return node.value;
  if (!isElement(node)) return "";
  if (node.tagName === "br") return "\n";
  if (node.tagName === "script" || node.tagName === "style") return "";
  return node.childNodes.map(plainText).join("");
}

export function plainTextNormalized(node: Node): string {
  return plainText(node).replace(/\s+/gu, " ").trim();
}

export { isElement, isText, attr, hasClass, classList };
export type { Node, Element, TextNode };
