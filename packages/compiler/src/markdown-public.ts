import { parse, type DefaultTreeAdapterMap } from "parse5";

import {
  elementToMarkdown,
  isElement,
  plainText,
  plainTextNormalized,
  type Element,
} from "./markdown.js";
import { normalizePlainText } from "./excerpt.js";

type Document = DefaultTreeAdapterMap["document"];
type Node = DefaultTreeAdapterMap["node"];

function findById(root: Node | Document, id: string): Element | null {
  if (isElement(root as Node) && (root as Element).attrs.some((a) => a.name === "id" && a.value === id)) {
    return root as Element;
  }
  const children = "childNodes" in root ? root.childNodes : [];
  for (const child of children) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

/** Public helper: HTML fragment → canonical Markdown. */
export function htmlFragmentToMarkdown(htmlSlice: string): string {
  const wrapped = `<div id="__frag__">${htmlSlice}</div>`;
  const doc = parse(wrapped) as Document;
  const frag = findById(doc, "__frag__");
  if (!frag) {
    return `${normalizePlainText(htmlSlice.replace(/<[^>]+>/gu, " "))}\n`;
  }
  return elementToMarkdown(frag);
}

export { elementToMarkdown, plainText, plainTextNormalized };
