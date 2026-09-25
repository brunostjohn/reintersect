import type { Editor } from "@tiptap/core";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
import { computePosition, flip, offset, shift, size, type VirtualElement } from "@floating-ui/dom";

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
  floatingElement.style.removeProperty("--suggestion-available-height");
  floatingElement.style.removeProperty("--suggestion-available-width");

  const { contextElement } = reference;
  const mainContent = contextElement?.closest('[role="dialog"]')
    ? null
    : contextElement?.closest("#main-content");
  floatingElement.style.scrollPadding =
    "env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)";
  const safeArea = getComputedStyle(floatingElement);
  const padding = {
    top: 8 + (Number.parseFloat(safeArea.scrollPaddingTop) || 0),
    right: 8 + (Number.parseFloat(safeArea.scrollPaddingRight) || 0),
    bottom: 8 + (Number.parseFloat(safeArea.scrollPaddingBottom) || 0),
    left: 8 + (Number.parseFloat(safeArea.scrollPaddingLeft) || 0),
  };
  const collisionOptions = mainContent ? { boundary: mainContent, padding } : { padding };
  const _ = computePosition(reference, floatingElement, {
    middleware: [
      offset(8),
      flip(collisionOptions),
      shift(collisionOptions),
      size({
        ...collisionOptions,
        apply: ({ availableHeight, availableWidth }) => {
          floatingElement.style.setProperty(
            "--suggestion-available-height",
            `${Math.max(0, availableHeight)}px`,
          );
          floatingElement.style.setProperty(
            "--suggestion-available-width",
            `${Math.max(0, availableWidth)}px`,
          );
        },
      }),
    ],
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
