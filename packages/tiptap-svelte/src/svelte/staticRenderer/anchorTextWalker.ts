import {
  createTextAnchor,
  emojiNodeCharacter,
  externalReferenceAnchorText,
  mentionAttrsOption,
  resolveTextAnchor,
  snapToWordBoundaries,
  type TextAnchor,
  type TextRange,
} from "@reintersect/tiptap/isomorphic";
import { Array, HashSet, Match, Option, pipe } from "effect";
import { isElementNode, isTextNode } from "./dom";
import { TEXT_BLOCK_SELECTOR } from "./selectionNormalizer";

const CONTAINER_BLOCK_SELECTOR = "li, blockquote"; // i18n-ignore: CSS selector
const SKIPPED_SELECTOR =
  'button, [aria-hidden="true"], [data-rei-copy-ignore], [data-anchor-skip], .sr-only, [hidden], [data-quote]';
const MENTION_SELECTOR = '[data-type="mention"]';
const EXTERNAL_REFERENCE_SELECTOR = '[data-type="externalReference"]';
const REFERENCE_BLOCK_SELECTOR = '[data-type="referenceBlock"]';
const EMOJI_SELECTOR = '[data-type="emoji"]';
const NODE_TYPE_ATTRIBUTE = "data-node-type";
const WALKED_NODE_VIEW_TYPES = HashSet.fromIterable<string>([
  "mention",
  "externalReference",
  "codeBlock",
  "storyTitle",
]);

interface TextPiece {
  readonly kind: "text";
  readonly node: Text;
  readonly text: string;
}

interface TokenPiece {
  readonly kind: "token";
  readonly element: Element;
  readonly text: string;
}

interface BlockEndPiece {
  readonly kind: "blockEnd";
  readonly element: Element;
  readonly text: string;
}

type Piece = TextPiece | TokenPiece | BlockEndPiece;

type Segment = Piece & TextRange;

type Bias = "start" | "end";

interface BoundaryPoint {
  readonly node: Node;
  readonly offset: number;
}

export interface AnchorTextIndex {
  readonly text: string;
  rangeFromOffsets(start: number, end: number): Range | null;
  offsetsFromRange(range: Range): TextRange | null;
}

const mentionText = (element: Element) => {
  const id = element.getAttribute("data-id");
  const fallback = Option.match(
    mentionAttrsOption({ id, itemType: element.getAttribute("data-mention-type") }),
    { onNone: () => "mention", onSome: () => id ?? "mention" },
  );

  return `@${element.getAttribute("data-text") ?? fallback}`;
};

const emojiText = (element: Element) =>
  pipe(
    emojiNodeCharacter(element.getAttribute("data-name")),
    Option.getOrElse(() => ""),
  );

const tokenText = (element: Element) =>
  Match.value(element).pipe(
    Match.when(
      (candidate: Element) => candidate.matches(MENTION_SELECTOR),
      (mention) => Option.some(mentionText(mention)),
    ),
    Match.when(
      (candidate: Element) => candidate.matches(EXTERNAL_REFERENCE_SELECTOR),
      (reference) =>
        Option.some(
          externalReferenceAnchorText({
            provider: reference.getAttribute("data-provider"),
            identifier: reference.getAttribute("data-identifier"),
            url: reference.getAttribute("data-url"),
            title: reference.getAttribute("data-title"),
          }),
        ),
    ),
    Match.when(
      (candidate: Element) => candidate.matches(EMOJI_SELECTOR),
      (emoji) => Option.some(emojiText(emoji)),
    ),
    Match.when(
      (candidate: Element) => candidate.tagName === "BR",
      () => Option.some("\n"),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const isOpaqueNodeView = (element: Element) =>
  pipe(
    Option.fromNullable(element.getAttribute(NODE_TYPE_ATTRIBUTE)),
    Option.exists((type) => !HashSet.has(WALKED_NODE_VIEW_TYPES, type)),
  );

const isInterBlockWhitespace = (node: Text) =>
  node.data.trim() === "" && node.parentElement?.matches(CONTAINER_BLOCK_SELECTOR) === true;

const referenceBlockText = (element: Element) => {
  const reference = element.matches(REFERENCE_BLOCK_SELECTOR)
    ? element
    : element.querySelector(REFERENCE_BLOCK_SELECTOR);

  if (reference === null) return "";

  return externalReferenceAnchorText(
    {
      provider: reference.getAttribute("data-provider"),
      identifier: reference.getAttribute("data-identifier"),
      url: reference.getAttribute("data-url"),
      title: reference.getAttribute("data-title"),
    },
    { block: true },
  );
};

const collectPieces = (node: Node, insideBlock: boolean): readonly Piece[] => {
  if (isTextNode(node)) {
    return insideBlock && !isInterBlockWhitespace(node)
      ? [{ kind: "text", node, text: node.data }]
      : [];
  }
  if (!isElementNode(node)) return [];

  if (
    node.matches(REFERENCE_BLOCK_SELECTOR) ||
    node.getAttribute(NODE_TYPE_ATTRIBUTE) === "referenceBlock"
  ) {
    const text = referenceBlockText(node);

    return text === "" ? [] : [{ kind: "token", element: node, text }];
  }

  const token = tokenText(node);
  if (Option.isSome(token)) {
    return insideBlock ? [{ kind: "token", element: node, text: token.value }] : [];
  }
  if (node.matches(SKIPPED_SELECTOR)) return [];
  if (isOpaqueNodeView(node)) return [];

  const isBlock = node.matches(TEXT_BLOCK_SELECTOR);
  const children = Array.flatMap(Array.fromIterable(node.childNodes), (child) =>
    collectPieces(child, insideBlock || isBlock),
  );

  return isBlock ? [...children, { kind: "blockEnd", element: node, text: "\n" }] : children;
};

const toSegments = (pieces: readonly Piece[]) =>
  pipe(
    Array.mapAccum(pieces, 0, (start, piece) => [
      start + piece.text.length,
      { ...piece, start, end: start + piece.text.length },
    ]),
    ([, segments]) => Array.filter(segments, (segment) => segment.end > segment.start),
  );

const segmentNode = (segment: Segment) =>
  segment.kind === "text" ? segment.node : segment.element;

const segmentRange = (segment: Segment) => {
  const range = segmentNode(segment).ownerDocument.createRange();

  Match.value(segment).pipe(
    Match.when({ kind: "text" }, ({ node }) => range.selectNodeContents(node)),
    Match.when({ kind: "token" }, ({ element }) => range.selectNode(element)),
    Match.when({ kind: "blockEnd" }, ({ element }) =>
      range.setStart(element, element.childNodes.length),
    ),
    Match.exhaustive,
  );
  return range;
};

const pointOffset = (segment: Segment, point: BoundaryPoint, bias: Bias) => {
  if (segment.kind === "text" && segment.node === point.node) {
    return Option.some(segment.start + Math.min(point.offset, segment.end - segment.start));
  }

  const range = segmentRange(segment);
  const position = range.comparePoint(point.node, point.offset);
  const atStart = range.startContainer === point.node && range.startOffset === point.offset;
  const atEnd = range.endContainer === point.node && range.endOffset === point.offset;

  if (position < 0 || atStart) return Option.some(segment.start);
  if (position === 0 && !atEnd && segment.kind !== "text") {
    return Option.some(bias === "start" ? segment.start : segment.end);
  }
  return Option.none();
};

const setBoundary = (range: Range, segment: Segment, offset: number, bias: Bias) =>
  Match.value(segment).pipe(
    Match.when({ kind: "text" }, ({ node, start }) =>
      bias === "start" ? range.setStart(node, offset - start) : range.setEnd(node, offset - start),
    ),
    Match.when({ kind: "token" }, ({ element }) =>
      bias === "start" ? range.setStartBefore(element) : range.setEndAfter(element),
    ),
    Match.when({ kind: "blockEnd" }, ({ element }) =>
      bias === "start"
        ? range.setStart(element, element.childNodes.length)
        : range.setEnd(element, element.childNodes.length),
    ),
    Match.exhaustive,
  );

export const buildAnchorTextIndex = (container: HTMLElement): AnchorTextIndex => {
  const segments = toSegments(collectPieces(container, container.matches(TEXT_BLOCK_SELECTOR)));
  const text = Array.join(
    Array.map(segments, (segment) => segment.text),
    "",
  );

  const offsetAt = (point: BoundaryPoint, bias: Bias) =>
    pipe(
      Array.findFirst(segments, (segment) => pointOffset(segment, point, bias)),
      Option.getOrElse(() => text.length),
    );

  const rangeFromOffsets = (start: number, end: number) => {
    if (start < 0 || end < start || end > text.length) return null;

    const range = container.ownerDocument.createRange();
    const endSegment = Array.findLast(segments, (segment) => segment.start < end);
    const startSegment = Array.findFirst(segments, (segment) => segment.end > start);

    range.selectNodeContents(container);
    range.collapse(true);
    if (Option.isSome(endSegment)) setBoundary(range, endSegment.value, end, "end");
    if (Option.isSome(startSegment)) setBoundary(range, startSegment.value, start, "start");
    if (start === end) range.collapse(false);
    return range;
  };

  const offsetsFromRange = (range: Range) => {
    if (!(container.contains(range.startContainer) && container.contains(range.endContainer))) {
      return null;
    }

    const start = offsetAt({ node: range.startContainer, offset: range.startOffset }, "start");
    const end = offsetAt({ node: range.endContainer, offset: range.endOffset }, "end");
    return { start, end: Math.max(start, end) };
  };

  return { text, rangeFromOffsets, offsetsFromRange };
};

interface AnchorFromRangeOptions {
  readonly container: HTMLElement;
  readonly range: Range;
}

export const anchorFromRange = (options: AnchorFromRangeOptions) => {
  const index = buildAnchorTextIndex(options.container);
  const offsets = index.offsetsFromRange(options.range);

  if (offsets === null || offsets.start === offsets.end) return null;
  return createTextAnchor({ text: index.text, ...offsets });
};

interface SnapRangeToWordsOptions {
  readonly container: HTMLElement;
  readonly range: Range;
}

export const snapRangeToWords = ({ container, range }: SnapRangeToWordsOptions) => {
  const index = buildAnchorTextIndex(container);
  const offsets = index.offsetsFromRange(range);
  if (offsets === null) return null;

  const snapped = snapToWordBoundaries({ text: index.text, ...offsets });

  return snapped.start === snapped.end ? null : index.rangeFromOffsets(snapped.start, snapped.end);
};

interface RangeFromAnchorOptions {
  readonly container: HTMLElement;
  readonly anchor: TextAnchor;
}

export const rangeFromAnchor = (options: RangeFromAnchorOptions) => {
  const index = buildAnchorTextIndex(options.container);
  const offsets = resolveTextAnchor({ text: index.text, anchor: options.anchor });

  return offsets === null ? null : index.rangeFromOffsets(offsets.start, offsets.end);
};
