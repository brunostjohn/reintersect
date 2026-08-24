import type { Editor } from "@tiptap/core";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
import { computePosition, flip, offset, shift, type VirtualElement } from "@floating-ui/dom";

/**
 * Where to append floating suggestion menus (slash, emoji, mention).
 *
 * Modal dialogs (bits-ui) intercept pointer events outside their subtree, so a
 * menu appended to document.body is unclickable when the editor lives inside a
 * modal (e.g. the Composer). Appending to the nearest dialog keeps the menu
 * interactive there, while non-modal editors keep the document.body behavior.
 */
export const getSuggestionAppendTarget = (editor: Editor): HTMLElement =>
  editor.view.dom.closest<HTMLElement>('[role="dialog"]') ?? document.body;

export const fallbackClientRect = (): DOMRect =>
  ({
    bottom: 0,
    height: 0,
    left: 0,
    right: 0,
    top: 0,
    width: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  }) as DOMRect;

export const consumeSuggestionKeydown = ({ event }: SuggestionKeyDownProps, handled: boolean) => {
  if (handled) event.stopPropagation();
  return handled;
};

export const updateFloatingPosition = (reference: VirtualElement, floatingElement: HTMLElement) => {
  const { contextElement } = reference;
  const mainContent = contextElement?.closest('[role="dialog"]')
    ? null
    : contextElement?.closest("#main-content");
  const collisionOptions = mainContent ? { boundary: mainContent, padding: 8 } : { padding: 8 };
  const _ = computePosition(reference, floatingElement, {
    middleware: [offset(8), flip(collisionOptions), shift(collisionOptions)],
    placement: "bottom-start",
    strategy: "fixed",
  }).then(({ strategy, x, y }) => {
    Object.assign(floatingElement.style, {
      left: `${x}px`,
      position: strategy,
      top: `${y}px`,
      width: "max-content",
      zIndex: "50",
    });
  });
};
