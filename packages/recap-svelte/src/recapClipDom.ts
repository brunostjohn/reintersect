import { Array, Option } from "effect";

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
export const SKIPPED_SELECTOR = 'button, [aria-hidden="true"], [data-rei-copy-ignore]';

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

export const textSkipping = (node: Node, skipped: string): string => {
  if (node.nodeType === TEXT_NODE) return node.textContent ?? "";
  if (isElement(node) && node.matches(skipped)) return "";

  return Array.join(
    Array.map(Array.fromIterable(node.childNodes), (child) => textSkipping(child, skipped)),
    "",
  );
};

export const isEditableRange = (range: Range) =>
  elementOf(range.startContainer)?.closest(EDITABLE_SELECTOR) != null ||
  elementOf(range.endContainer)?.closest(EDITABLE_SELECTOR) != null;

interface ClampRangeOptions {
  readonly range: Range;
  readonly start: Element;
  readonly end: Element;
}

export const clampRange = ({ range, start, end }: ClampRangeOptions) => {
  const bounds = start.ownerDocument.createRange();
  const clamped = start.ownerDocument.createRange();

  bounds.setStart(start, 0);
  bounds.setEnd(end, end.childNodes.length);

  const from = range.compareBoundaryPoints(Range.START_TO_START, bounds) < 0 ? bounds : range;
  const to = range.compareBoundaryPoints(Range.END_TO_END, bounds) > 0 ? bounds : range;

  clamped.setStart(from.startContainer, from.startOffset);
  clamped.setEnd(to.endContainer, to.endOffset);
  return clamped;
};

export const elementsInRange = (range: Range, selector: string) => {
  const common = elementOf(range.commonAncestorContainer);
  const around = Option.fromNullable(common?.closest(selector));
  const inside = Array.fromIterable(common?.querySelectorAll(selector) ?? []);

  return Array.filter([...Option.toArray(around), ...inside], (element) =>
    range.intersectsNode(element),
  );
};
