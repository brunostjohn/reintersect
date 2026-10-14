import { isElementNode } from "./dom";

const MENTION_SELECTOR =
  '[data-type="mention"], [data-type="externalReference"], [data-type="referenceBlock"]';
// i18n-ignore: CSS selector
export const TEXT_BLOCK_SELECTOR = "p, h1, h2, h3, h4, h5, h6, blockquote, pre, li";

interface SelectTripleClickedBlockOptions {
  container: HTMLElement;
  selection: Selection;
  target: EventTarget | null;
}

interface DocumentSelectionState {
  containers: Set<HTMLElement>;
  listener: () => void;
  selectedMentions: Set<HTMLElement>;
  ranged: boolean;
}

const documentSelectionStates = new WeakMap<Document, DocumentSelectionState>();

const rangesMatch = (left: Range, right: Range): boolean =>
  left.startContainer === right.startContainer &&
  left.startOffset === right.startOffset &&
  left.endContainer === right.endContainer &&
  left.endOffset === right.endOffset;

const isBackwardSelection = (selection: Selection, range: Range): boolean =>
  selection.anchorNode === range.endContainer &&
  selection.anchorOffset === range.endOffset &&
  !(selection.anchorNode === range.startContainer && selection.anchorOffset === range.startOffset);

export const normalizeMentionRange = (range: Range, container: HTMLElement): Range => {
  const normalized = range.cloneRange();
  for (const mention of Array.from(container.querySelectorAll<HTMLElement>(MENTION_SELECTOR))) {
    if (!normalized.intersectsNode(mention)) continue;

    const mentionRange = container.ownerDocument.createRange();
    mentionRange.selectNode(mention);
    if (normalized.compareBoundaryPoints(mentionRange.START_TO_START, mentionRange) > 0) {
      normalized.setStart(mentionRange.startContainer, mentionRange.startOffset);
    }
    if (normalized.compareBoundaryPoints(mentionRange.END_TO_END, mentionRange) < 0) {
      normalized.setEnd(mentionRange.endContainer, mentionRange.endOffset);
    }
  }

  return normalized;
};

const replaceSelectionRange = (selection: Selection, range: Range, backward = false) => {
  if (typeof selection.setBaseAndExtent === "function") {
    if (backward) {
      selection.setBaseAndExtent(
        range.endContainer,
        range.endOffset,
        range.startContainer,
        range.startOffset,
      );
      return;
    }
    selection.setBaseAndExtent(
      range.startContainer,
      range.startOffset,
      range.endContainer,
      range.endOffset,
    );
    return;
  }
  selection.removeAllRanges();
  selection.addRange(range);
};

const clearSelectedMentions = (state: DocumentSelectionState) => {
  for (const mention of state.selectedMentions) {
    mention.removeAttribute("data-rei-selected");
  }
  state.selectedMentions.clear();
};

const findSelectionContainer = (
  state: DocumentSelectionState,
  range: Range,
): HTMLElement | null => {
  let match: HTMLElement | null = null;
  for (const container of state.containers) {
    if (!container.contains(range.commonAncestorContainer)) continue;
    if (!match || match.contains(container)) match = container;
  }
  return match;
};

const syncDocumentSelection = (doc: Document, state: DocumentSelectionState) => {
  clearSelectedMentions(state);
  const selection = doc.getSelection();
  state.ranged = selection !== null && !selection.isCollapsed;
  if (!(selection && state.ranged && selection.rangeCount === 1)) return;

  const current = selection.getRangeAt(0);
  const container = findSelectionContainer(state, current);
  if (!container) return;

  const normalized = normalizeMentionRange(current, container);
  if (!rangesMatch(current, normalized)) {
    replaceSelectionRange(selection, normalized, isBackwardSelection(selection, current));
  }

  for (const mention of Array.from(container.querySelectorAll<HTMLElement>(MENTION_SELECTOR))) {
    if (!normalized.intersectsNode(mention)) continue;
    mention.setAttribute("data-rei-selected", "");
    state.selectedMentions.add(mention);
  }
};

/**
 * Registers a read-only content container with the document's shared selection observer.
 * Live editors keep selection ownership inside ProseMirror.
 */
export const registerReadOnlyMentionSelection = (container: HTMLElement): (() => void) => {
  const doc = container.ownerDocument;
  const existing = documentSelectionStates.get(doc);
  const state: DocumentSelectionState = existing ?? {
    containers: new Set(),
    listener: () => syncDocumentSelection(doc, state),
    selectedMentions: new Set(),
    ranged: false,
  };
  if (!existing) {
    documentSelectionStates.set(doc, state);
    doc.addEventListener("selectionchange", state.listener);
  }

  state.containers.add(container);
  if (!existing || state.ranged) state.listener();

  return () => {
    const currentState = documentSelectionStates.get(doc);
    if (!currentState) return;
    currentState.containers.delete(container);
    for (const mention of currentState.selectedMentions) {
      if (!container.contains(mention)) continue;
      mention.removeAttribute("data-rei-selected");
      currentState.selectedMentions.delete(mention);
    }
    if (currentState.containers.size > 0) return;
    doc.removeEventListener("selectionchange", currentState.listener);
    documentSelectionStates.delete(doc);
  };
};

/**
 * Chromium treats inline-flex interactive nodes as triple-click boundaries, so replace
 * its clipped range with the surrounding read-only text block.
 */
export const selectTripleClickedBlock = ({
  container,
  selection,
  target,
}: SelectTripleClickedBlockOptions): boolean => {
  if (selection.isCollapsed || selection.rangeCount !== 1) return false;
  const targetElement = isElementNode(target) ? target : null;
  const block = targetElement?.closest(TEXT_BLOCK_SELECTOR) ?? null;
  if (!(block && container.contains(block))) return false;

  const range = container.ownerDocument.createRange();
  range.selectNodeContents(block);
  replaceSelectionRange(selection, range);
  return true;
};
