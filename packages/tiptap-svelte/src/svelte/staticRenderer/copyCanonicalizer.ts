import type { ClipboardPayload } from "#svelte/clipboard.ts";
// Import the isomorphic barrel, not a deep path: tsdown bundles dist/isomorphic
// into a single index.js, so deep imports don't exist in the published dist.
import {
  customEmojiShortcode,
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
  externalReferenceText,
  type QuoteAttrs,
  quoteClipboardAttributes,
  REI_CLIPBOARD_ORIGIN_ATTRIBUTE,
  REI_CLIPBOARD_ORIGIN_VALUE,
  VideoAttrsSchema,
  VideoMomentAttrsSchema,
  videoMomentText,
  videoText,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { canonicalizePolls } from "#svelte/nodes/poll/clipboard.ts";
import { isElementNode, isTextNode } from "./dom";
import { quoteProvenanceFromRange } from "./quoteProvenance";
import { normalizeMentionRange } from "./selectionNormalizer";

/**
 * Canonical clipboard flavors for copies made from read-only rendered content.
 *
 * Browsers re-serialize DOM selections when writing text/html to the clipboard;
 * WebKit in particular inlines computed styles into span wrappers, turning our
 * semantic markup (<strong>, <h2>, <ul><li><p>) into styled spans that parse
 * poorly on paste. Building the payload from the live DOM ourselves keeps the
 * markup canonical, and the origin marker lets the paste pipeline skip external
 * cleanup entirely (see isomorphic/clipboardOrigin.ts).
 */
interface BuildClipboardPayloadOptions {
  ranges: readonly Range[];
  container: HTMLElement;
  plainText: string;
  provenance?: QuoteAttrs | null;
}

const REFERENCE_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-provider",
  "data-identifier",
  "data-url",
  "data-title",
] as const;

const decodeReferenceAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const MENTION_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-id",
  "data-text",
  "data-mention-type",
  "data-mention-id",
  "data-mention-emoji",
  "data-mention-context",
] as const;

const RENDERED_QUOTE_SELECTOR = "[data-quote]";

const BLOCK_ELEMENTS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DETAILS",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "LI",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "UL",
]);

const referenceAttrsOf = (element: Element) => ({
  provider: element.getAttribute("data-provider"),
  identifier: element.getAttribute("data-identifier"),
  url: element.getAttribute("data-url"),
  title: element.getAttribute("data-title"),
});

const copyReferenceAttributes = (from: Element, to: Element) => {
  for (const attribute of REFERENCE_CLIPBOARD_ATTRIBUTES) {
    const value = from.getAttribute(attribute);
    if (value !== null) to.setAttribute(attribute, value);
  }
};

const canonicalizeReferenceBlocks = (root: HTMLElement) => {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('[data-type="referenceBlock"]'));

  for (const block of blocks) {
    const canonical = root.ownerDocument.createElement("div");
    const link = root.ownerDocument.createElement("a");
    const attrs = referenceAttrsOf(block);

    copyReferenceAttributes(block, canonical);
    if (attrs.url !== null) link.setAttribute("href", attrs.url);
    link.textContent = Option.match(decodeReferenceAttrs(attrs), {
      onNone: () => "",
      onSome: externalReferenceLabel,
    });
    canonical.append(link);
    block.replaceWith(canonical);
  }
  return blocks.length > 0;
};

const canonicalizeExternalReferences = (root: HTMLElement) => {
  const references = Array.from(
    root.querySelectorAll<HTMLElement>('[data-type="externalReference"]'),
  );

  for (const reference of references) {
    const canonical = root.ownerDocument.createElement("span");
    copyReferenceAttributes(reference, canonical);
    canonical.textContent = externalReferenceText(referenceAttrsOf(reference));
    reference.replaceWith(canonical);
  }
  return references.length > 0;
};

const canonicalizeCustomEmoji = (root: HTMLElement) => {
  const emoji = Array.from(root.querySelectorAll<HTMLElement>('[data-type="customEmoji"]'));

  for (const element of emoji) {
    const canonical = root.ownerDocument.createElement("span");
    const name = element.getAttribute("data-name") ?? "";
    canonical.setAttribute("data-type", "customEmoji");
    canonical.setAttribute("data-id", element.getAttribute("data-id") ?? "");
    canonical.setAttribute("data-name", name);
    canonical.textContent = customEmojiShortcode(name);
    element.replaceWith(canonical);
  }
  return emoji.length > 0;
};

const canonicalizeMentions = (root: HTMLElement): boolean => {
  const mentions = Array.from(root.querySelectorAll<HTMLElement>('[data-type="mention"]'));
  for (const mention of mentions) {
    const canonical = root.ownerDocument.createElement("span");
    for (const attribute of MENTION_CLIPBOARD_ATTRIBUTES) {
      const value = mention.getAttribute(attribute);
      if (value !== null) canonical.setAttribute(attribute, value);
    }
    canonical.textContent = `@${mention.getAttribute("data-text") ?? mention.textContent ?? ""}`;
    mention.replaceWith(canonical);
  }
  return mentions.length > 0;
};

interface ReplaceWithCanonicalOptions {
  element: Element;
  tagName: "div" | "span";
  attributes: readonly string[];
  text: string;
}

const VIDEO_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-id",
  "data-title",
  "data-size",
  "data-mime-type",
  "data-duration-ms",
  "data-aspect-ratio",
] as const;

const VIDEO_MOMENT_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-asset-id",
  "data-time-ms",
  "data-label",
] as const;

const decodeVideoAttrs = Schema.decodeUnknownOption(VideoAttrsSchema);
const decodeVideoMomentAttrs = Schema.decodeUnknownOption(VideoMomentAttrsSchema);

const numericAttribute = (element: Element, name: string) => {
  const value = element.getAttribute(name);

  return value === null ? null : Number(value);
};

const replaceWithCanonical = ({
  element,
  tagName,
  attributes,
  text,
}: ReplaceWithCanonicalOptions) => {
  const canonical = element.ownerDocument.createElement(tagName);

  for (const attribute of attributes) {
    const value = element.getAttribute(attribute);
    if (value !== null) canonical.setAttribute(attribute, value);
  }

  canonical.textContent = text;
  element.replaceWith(canonical);
};

const canonicalizeVideos = (root: HTMLElement) => {
  const videos = Array.from(root.querySelectorAll('[data-type="video"]'));

  for (const video of videos) {
    const attrs = decodeVideoAttrs({
      id: video.getAttribute("data-id"),
      title: video.getAttribute("data-title"),
      size: numericAttribute(video, "data-size"),
      type: video.getAttribute("data-mime-type"),
      durationMs: numericAttribute(video, "data-duration-ms"),
      aspectRatio: video.getAttribute("data-aspect-ratio"),
    });

    replaceWithCanonical({
      element: video,
      tagName: "div",
      attributes: VIDEO_CLIPBOARD_ATTRIBUTES,
      text: Option.match(attrs, {
        onNone: () => video.getAttribute("data-title") ?? "",
        onSome: videoText,
      }),
    });
  }

  return videos.length > 0;
};

const canonicalizeVideoMoments = (root: HTMLElement) => {
  const moments = Array.from(root.querySelectorAll('[data-type="videoMoment"]'));

  for (const moment of moments) {
    const attrs = decodeVideoMomentAttrs({
      assetId: moment.getAttribute("data-asset-id"),
      timeMs: numericAttribute(moment, "data-time-ms"),
      label: moment.getAttribute("data-label"),
    });

    replaceWithCanonical({
      element: moment,
      tagName: "span",
      attributes: VIDEO_MOMENT_CLIPBOARD_ATTRIBUTES,
      text: Option.match(attrs, {
        onNone: () => moment.getAttribute("data-label") ?? "",
        onSome: videoMomentText,
      }),
    });
  }

  return moments.length > 0;
};

const serializeCanonicalText = (root: HTMLElement): string => {
  const serialize = (node: Node): string => {
    if (isTextNode(node)) return node.data;
    if (!isElementNode(node)) return "";
    if (node.tagName === "BR") return "\n";
    if (node.tagName === "FILE") return node.getAttribute("data-title") ?? "";
    if (node.getAttribute("data-type") === "referenceBlock") {
      return `${externalReferenceText(referenceAttrsOf(node))}\n`;
    }

    let text = Array.from(node.childNodes, serialize).join("");
    if (BLOCK_ELEMENTS.has(node.tagName) && !text.endsWith("\n")) {
      text += "\n";
    }
    return text;
  };

  return serialize(root).replace(/\n+$/, "");
};

const resolveFirstSelectedListItem = (list: Element, range: Range): Element | null => {
  const startNode = range.startContainer;
  // Range starting at the list boundary: startOffset indexes the list's childNodes.
  if (startNode === list) {
    for (let index = range.startOffset; index < list.childNodes.length; index++) {
      const child = list.childNodes[index];
      if (isElementNode(child) && child.tagName === "LI") return child;
    }
    return null;
  }
  const startElement = isElementNode(startNode) ? startNode : startNode.parentElement;
  const item = startElement?.closest("li");
  return item?.parentElement === list ? item : null;
};

/**
 * A partially-copied ordered list must keep its numbering: the paste side parses
 * the start attribute, so stamp the ordinal of the first selected item onto the
 * cloned <ol> wrapper (native copy serialization does the same).
 */
const stampOrderedListStart = (wrapper: Element, list: Element, range: Range) => {
  const firstItem = resolveFirstSelectedListItem(list, range);
  if (!firstItem) return;

  const items = Array.from(list.children).filter((child) => child.tagName === "LI");
  const index = items.indexOf(firstItem);
  if (index <= 0) return;

  const baseStart = Number.parseInt(list.getAttribute("start") ?? "1", 10) || 1;
  wrapper.setAttribute("start", String(baseStart + index));
};

/**
 * cloneContents keeps partially-selected element shells below the common
 * ancestor but drops the ancestor chain above it. Re-wrap in cloned ancestors
 * so partial selections keep their <ul>/<li>/<strong>/<pre> context. DIVs are
 * skipped: they are non-semantic wrappers (.tiptapEditor, renderer shells)
 * whose classes must not leak into the clipboard.
 */
const wrapInSemanticAncestors = (range: Range, container: HTMLElement): Node => {
  let fragment: Node = range.cloneContents();
  const { commonAncestorContainer } = range;
  let ancestor = isElementNode(commonAncestorContainer)
    ? commonAncestorContainer
    : commonAncestorContainer.parentElement;
  while (ancestor && ancestor !== container) {
    if (ancestor.tagName !== "DIV" && !ancestor.matches(RENDERED_QUOTE_SELECTOR)) {
      const wrapper = ancestor.cloneNode(false);
      if (isElementNode(wrapper) && ancestor.tagName === "OL") {
        stampOrderedListStart(wrapper, ancestor, range);
      }
      wrapper.appendChild(fragment);
      fragment = wrapper;
    }
    ancestor = ancestor.parentElement;
  }
  return fragment;
};

/**
 * Returns null when the selection is empty or not fully inside `container` —
 * the caller must then fall through to native copy. Selections spanning multiple
 * rendered-content containers (e.g. two chat messages) intentionally fall through;
 * the paste pipeline's source gating still protects them.
 */
export const buildClipboardPayload = ({
  ranges,
  container,
  plainText,
  provenance,
}: BuildClipboardPayloadOptions): ClipboardPayload | null => {
  const selectedRanges = ranges
    .filter((range) => !range.collapsed)
    .map((range) => normalizeMentionRange(range, container));
  if (selectedRanges.length === 0) return null;
  for (const range of selectedRanges) {
    if (!container.contains(range.commonAncestorContainer)) return null;
  }

  const doc = container.ownerDocument;
  const root = doc.createElement("div");
  root.setAttribute(REI_CLIPBOARD_ORIGIN_ATTRIBUTE, REI_CLIPBOARD_ORIGIN_VALUE);
  if (provenance) {
    for (const [name, value] of Object.entries(quoteClipboardAttributes(provenance))) {
      root.setAttribute(name, value);
    }
  }

  for (const range of selectedRanges) {
    root.appendChild(wrapInSemanticAncestors(range, container));
  }

  // Mentions are atomic content even though their read-only DOM contains avatars,
  // icons, and labels. Replace any selected live subtree with the same minimal
  // markup emitted by the editor extension so partial selections cannot leak UI
  // chrome or paste as an image plus unstructured text.
  const hasPolls = canonicalizePolls(root);
  const hasMentions = canonicalizeMentions(root);
  const hasBlocks = canonicalizeReferenceBlocks(root);
  const hasReferences = canonicalizeExternalReferences(root) || hasBlocks;
  const hasCustomEmoji = canonicalizeCustomEmoji(root);
  const hasVideos = canonicalizeVideos(root);
  const hasVideoMoments = canonicalizeVideoMoments(root);

  // cloneContents ignores user-select/pointer-events, so interactive-node UI
  // chrome must be scrubbed explicitly: buttons, aria-hidden decorations, and
  // anything opting out via data-rei-copy-ignore (code-block toolbars, file
  // cards — the latter contribute a hidden canonical <file> element instead).
  for (const chrome of Array.from(
    root.querySelectorAll(
      `button, [aria-hidden="true"], [data-rei-copy-ignore], ${RENDERED_QUOTE_SELECTOR}`,
    ),
  )) {
    chrome.remove();
  }

  return {
    html: root.outerHTML,
    text:
      hasMentions || hasReferences || hasCustomEmoji || hasVideos || hasVideoMoments || hasPolls
        ? serializeCanonicalText(root)
        : plainText || (root.textContent ?? ""),
  };
};

/**
 * Copy-event glue. Returns true when it wrote the clipboard (and prevented the
 * browser's own serialization), false when native copy should proceed.
 *
 * setData inside a copy listener is synchronous and supported everywhere we run,
 * including Electron — native "copy" menu roles dispatch the same DOM event.
 */
export const handleCanonicalCopy = (event: ClipboardEvent, container: HTMLElement): boolean => {
  const selection = container.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;

  const ranges = Array.from({ length: selection.rangeCount }, (_, index) =>
    selection.getRangeAt(index),
  );
  const [range] = ranges;
  const payload = buildClipboardPayload({
    ranges,
    container,
    plainText: selection.toString(),
    provenance:
      ranges.length === 1 && range ? quoteProvenanceFromRange({ container, range }) : null,
  });
  if (!(payload && event.clipboardData)) return false;

  event.preventDefault();
  event.clipboardData.setData("text/html", payload.html);
  event.clipboardData.setData("text/plain", payload.text);
  return true;
};
