import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { NodeSelection } from "@tiptap/pm/state";

const pasteScrollIntents = new WeakMap<Editor, { reveal: () => void; cancel: () => void }>();
const PASTE_SCROLL_CANCEL_EVENTS = ["keydown", "beforeinput", "pointerdown", "touchstart", "wheel"];

export const continuePasteScroll = (editor: Editor) => pasteScrollIntents.get(editor)?.reveal();

export const scrollSelectionAfterLayout = (editor: Editor) => {
  pasteScrollIntents.get(editor)?.cancel();
  if (editor.isDestroyed || !editor.isFocused) return;

  const { selection } = editor.state;
  const document = editor.view.dom.ownerDocument;
  const cancel = () => {
    if (pasteScrollIntents.get(editor) === intent) pasteScrollIntents.delete(editor);
    PASTE_SCROLL_CANCEL_EVENTS.forEach((event) => {
      document.removeEventListener(event, cancel, true);
    });
    editor.off("selectionUpdate", cancel);
    editor.off("blur", cancel);
    editor.off("unmount", cancel);
    editor.off("destroy", cancel);
  };
  const reveal = () => {
    document.defaultView?.requestAnimationFrame(() => {
      if (pasteScrollIntents.get(editor) !== intent) return;
      if (editor.isDestroyed || !editor.isFocused || !editor.state.selection.eq(selection)) {
        cancel();
        return;
      }
      editor.commands.scrollIntoView();
    });
  };
  const intent = { cancel, reveal };
  pasteScrollIntents.set(editor, intent);
  PASTE_SCROLL_CANCEL_EVENTS.forEach((event) => {
    document.addEventListener(event, cancel, { capture: true, passive: true });
  });
  editor.on("selectionUpdate", cancel);
  editor.on("blur", cancel);
  editor.on("unmount", cancel);
  editor.on("destroy", cancel);
  reveal();
};

interface ClearanceRule {
  threshold: number;
  margin: number;
}

const EDGE_CLEARANCE = { threshold: 48, margin: 64 };
const START_REVEAL = { threshold: 0, margin: 16 };
const CARET_REVEAL = { threshold: 0, margin: 16 };
const TARGET_END_REVEAL = { threshold: 0, margin: 16 };

interface Rect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface ScrollElementOptions {
  band: Rect;
  element: HTMLElement;
  endRule: ClearanceRule;
  rect: Rect;
  windowRef: Window;
}

const visibleViewport = (windowRef: Window): Rect => {
  const viewport = windowRef.visualViewport;
  if (!viewport) {
    return { top: 0, bottom: windowRef.innerHeight, left: 0, right: windowRef.innerWidth };
  }

  return {
    top: 0,
    bottom: viewport.height,
    left: 0,
    right: viewport.width,
  };
};

const selectionTarget = (view: EditorView) => {
  const { selection } = view.state;
  if (selection instanceof NodeSelection) {
    const node = view.nodeDOM(selection.from);
    if (node instanceof HTMLElement) return { rect: node.getBoundingClientRect(), from: node };
  }

  return { rect: view.coordsAtPos(selection.head, 1), from: view.domAtPos(selection.head).node };
};

const findScrollTarget = (
  element: HTMLElement | null,
  editorId: string,
): HTMLElement | undefined => {
  if (!element) return;
  if (element.dataset.tiptapScrollTarget === editorId) return element;

  return findScrollTarget(element.parentElement, editorId);
};

interface AxisWindowOptions {
  leading: number;
  trailing: number;
  start: number;
  end: number;
  startRule: ClearanceRule;
  endRule: ClearanceRule;
}

const axisDelta = ({ leading, trailing, start, end, startRule, endRule }: AxisWindowOptions) => {
  const span = end - start;
  if (span <= 0) return 0;

  const startThreshold = Math.min(startRule.threshold, span / 4);
  const startMargin = Math.min(startRule.margin, span / 3);
  const endThreshold = Math.min(endRule.threshold, span / 4);
  const endMargin = Math.min(endRule.margin, span / 3);
  if (leading < start + startThreshold) return leading - start - startMargin;
  if (trailing > end - endThreshold) {
    return trailing - leading > span ? leading - start + startMargin : trailing - end + endMargin;
  }

  return 0;
};

const scrollElement = ({ band, element, endRule, rect, windowRef }: ScrollElementOptions) => {
  const bounds = element.getBoundingClientRect();
  const scrollPaddingTop = Number.parseFloat(windowRef.getComputedStyle(element).scrollPaddingTop);
  const topClearance = Number.isFinite(scrollPaddingTop) ? scrollPaddingTop : 0;
  const moveY = axisDelta({
    leading: rect.top,
    trailing: rect.bottom,
    start: Math.max(bounds.top + topClearance, band.top),
    end: Math.min(bounds.top + element.clientHeight, band.bottom),
    startRule: START_REVEAL,
    endRule,
  });
  const moveX = axisDelta({
    leading: rect.left,
    trailing: rect.right,
    start: Math.max(bounds.left, band.left),
    end: Math.min(bounds.left + element.clientWidth, band.right),
    startRule: EDGE_CLEARANCE,
    endRule: EDGE_CLEARANCE,
  });
  if (!(moveX || moveY)) return rect;

  const startX = element.scrollLeft;
  const startY = element.scrollTop;
  element.scrollTop += moveY;
  element.scrollLeft += moveX;
  const shiftX = element.scrollLeft - startX;
  const shiftY = element.scrollTop - startY;
  return {
    top: rect.top - shiftY,
    bottom: rect.bottom - shiftY,
    left: rect.left - shiftX,
    right: rect.right - shiftX,
  };
};

interface ScrollAncestorsOptions {
  band: Rect;
  body: HTMLElement;
  documentElement: HTMLElement;
  endRule: ClearanceRule;
  node: Node | null;
  rect: Rect;
  windowRef: Window;
}

const scrollAncestors = ({
  band,
  body,
  documentElement,
  endRule,
  node,
  rect,
  windowRef,
}: ScrollAncestorsOptions): void => {
  if (!node) return;
  if (!(node instanceof HTMLElement)) {
    scrollAncestors({
      band,
      body,
      documentElement,
      endRule,
      node: node.parentNode,
      rect,
      windowRef,
    });
    return;
  }
  if (node === body || node === documentElement) return;

  const nextRect = scrollElement({ band, element: node, endRule, rect, windowRef });
  const { position } = windowRef.getComputedStyle(node);
  if (position === "fixed" || position === "sticky") return;

  scrollAncestors({
    band,
    body,
    documentElement,
    endRule,
    node: position === "absolute" ? node.offsetParent : node.parentNode,
    rect: nextRect,
    windowRef,
  });
};

export const scrollCaretIntoView = (view: EditorView, editorId: string): boolean => {
  if (!view.dom.isConnected) return true;
  const windowRef = view.dom.ownerDocument.defaultView;
  if (!windowRef) return true;

  const band = visibleViewport(windowRef);
  const { body, documentElement } = view.dom.ownerDocument;
  const { rect, from: node } = selectionTarget(view);
  const scrollTarget = findScrollTarget(view.dom, editorId);
  const editorBottom = view.dom.getBoundingClientRect().bottom;
  const targetBottom = scrollTarget?.isConnected
    ? scrollTarget.getBoundingClientRect().bottom
    : undefined;
  const selectionElement = node instanceof HTMLElement ? node : node.parentElement;
  const computedLineHeight = selectionElement
    ? Number.parseFloat(windowRef.getComputedStyle(selectionElement).lineHeight)
    : 0;
  const caretHeight = Math.max(
    1,
    rect.bottom - rect.top,
    Number.isFinite(computedLineHeight) ? computedLineHeight : 0,
  );
  const { doc, selection } = view.state;
  const selectionAtDocumentEnd = selection.empty && selection.$head.pos === doc.content.size - 1;
  const caretAtRenderedEnd =
    selectionAtDocumentEnd ||
    (editorBottom >= rect.bottom && editorBottom - rect.bottom <= caretHeight);
  const targetFits =
    caretAtRenderedEnd &&
    targetBottom !== undefined &&
    targetBottom >= rect.bottom &&
    targetBottom - rect.top <= band.bottom - band.top;
  const endRule = targetFits ? TARGET_END_REVEAL : CARET_REVEAL;
  const targetRect = targetFits ? { ...rect, bottom: targetBottom } : rect;

  scrollAncestors({ band, body, documentElement, endRule, node, rect: targetRect, windowRef });

  return true;
};
