import { Array } from "effect";

const ELEMENT_NODE = 1;

const TEXT_NODE = 3;

const BLOCK_TAGS: ReadonlySet<string> = new Set([
  "p",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
]);

// i18n-ignore: CSS selector
const SKIPPED_SELECTOR = 'button, [aria-hidden="true"], [data-rei-copy-ignore]';

// i18n-ignore: CSS selector
const EDITABLE_SELECTOR = 'input, textarea, [contenteditable=""], [contenteditable="true"]';

const isElement = (node: Node): node is Element => node.nodeType === ELEMENT_NODE;

export const elementOf = (node: Node) => (isElement(node) ? node : node.parentElement);

export const textOffsetWithin = (element: Element, node: Node, offset: number) => {
  const range = element.ownerDocument.createRange();

  range.selectNodeContents(element);
  range.setEnd(node, offset);
  return range.toString().length;
};

const blockText = (node: Node): string => {
  if (node.nodeType === TEXT_NODE) return node.textContent ?? "";
  if (!isElement(node)) return "";
  if (node.localName === "br") return "\n";
  if (node.matches(SKIPPED_SELECTOR)) return "";

  const inner = Array.join(Array.map(Array.fromIterable(node.childNodes), blockText), "");

  return BLOCK_TAGS.has(node.localName) ? `${inner}\n` : inner;
};

export const rangeBlockText = (range: Range) =>
  Array.join(Array.map(Array.fromIterable(range.cloneContents().childNodes), blockText), "");

export const isEditableRange = (range: Range) =>
  elementOf(range.startContainer)?.closest(EDITABLE_SELECTOR) != null ||
  elementOf(range.endContainer)?.closest(EDITABLE_SELECTOR) != null;
