// Import the isomorphic barrel, not a deep path: tsdown bundles dist/isomorphic
// into a single index.js, so deep imports don't exist in the published dist.
import { REI_CLIPBOARD_ORIGIN_ATTRIBUTE, REI_CLIPBOARD_ORIGIN_VALUE } from "@/isomorphic";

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
export interface ClipboardPayload {
  html: string;
  text: string;
}

interface BuildClipboardPayloadOptions {
  ranges: Range[];
  container: HTMLElement;
  plainText: string;
}

const resolveFirstSelectedListItem = (list: Element, range: Range): Element | null => {
  const startNode = range.startContainer;
  // Range starting at the list boundary: startOffset indexes the list's childNodes.
  if (startNode === list) {
    for (let index = range.startOffset; index < list.childNodes.length; index++) {
      const child = list.childNodes[index];
      if (child instanceof Element && child.tagName === "LI") return child;
    }
    return null;
  }
  const startElement = startNode instanceof Element ? startNode : startNode.parentElement;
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
  let ancestor =
    commonAncestorContainer instanceof Element
      ? commonAncestorContainer
      : commonAncestorContainer.parentElement;
  while (ancestor && ancestor !== container) {
    if (ancestor.tagName !== "DIV") {
      const wrapper = ancestor.cloneNode(false);
      if (wrapper instanceof Element && ancestor.tagName === "OL") {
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
}: BuildClipboardPayloadOptions): ClipboardPayload | null => {
  const selectedRanges = ranges.filter((range) => !range.collapsed);
  if (selectedRanges.length === 0) return null;
  for (const range of selectedRanges) {
    if (!container.contains(range.commonAncestorContainer)) return null;
  }

  const doc = container.ownerDocument;
  const root = doc.createElement("div");
  root.setAttribute(REI_CLIPBOARD_ORIGIN_ATTRIBUTE, REI_CLIPBOARD_ORIGIN_VALUE);

  for (const range of selectedRanges) {
    root.appendChild(wrapInSemanticAncestors(range, container));
  }

  // cloneContents ignores user-select/pointer-events, so interactive-node UI
  // chrome must be scrubbed explicitly: buttons, aria-hidden decorations, and
  // anything opting out via data-rei-copy-ignore (code-block toolbars, file
  // cards — the latter contribute a hidden canonical <file> element instead).
  for (const chrome of Array.from(
    root.querySelectorAll('button, [aria-hidden="true"], [data-rei-copy-ignore]'),
  )) {
    chrome.remove();
  }

  return {
    html: root.outerHTML,
    text: plainText || (root.textContent ?? ""),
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
  const payload = buildClipboardPayload({
    ranges,
    container,
    plainText: selection.toString(),
  });
  if (!(payload && event.clipboardData)) return false;

  event.preventDefault();
  event.clipboardData.setData("text/html", payload.html);
  event.clipboardData.setData("text/plain", payload.text);
  return true;
};
