import {
  type QuoteAttrs,
  type QuoteSource,
  QuoteSourceSchema,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { anchorFromRange } from "./anchorTextWalker";
import { isElementNode } from "./dom";

const ANCHOR_CONTAINER_SELECTOR = "[data-anchor-kind]";

interface QuoteProvenanceFromRangeOptions {
  container: HTMLElement;
  range: Range;
}

const decodeQuoteSource = Schema.decodeUnknownOption(QuoteSourceSchema);

export const readAnchorSource = (container: HTMLElement): QuoteSource | null =>
  Option.getOrNull(
    decodeQuoteSource({ kind: container.dataset.anchorKind, id: container.dataset.anchorId }),
  );

export const closestAnchorContainer = (node: Node) => {
  const element = isElementNode(node) ? node : node.parentElement;
  return element?.closest<HTMLElement>(ANCHOR_CONTAINER_SELECTOR) ?? null;
};

export const quoteProvenanceFromRange = ({
  container,
  range,
}: QuoteProvenanceFromRangeOptions): QuoteAttrs | null => {
  const anchorContainer = closestAnchorContainer(range.startContainer);
  if (!anchorContainer || anchorContainer !== closestAnchorContainer(range.endContainer)) {
    return null;
  }
  if (!(anchorContainer.contains(container) || container.contains(anchorContainer))) return null;

  const source = readAnchorSource(anchorContainer);
  if (!source) return null;

  const anchor = anchorFromRange({ container: anchorContainer, range });
  if (!anchor || anchor.exact.trim().length === 0) return null;
  if (anchor.exact.length > TEXT_ANCHOR_EXACT_MAX_LENGTH) return null;

  return { source, anchor };
};
