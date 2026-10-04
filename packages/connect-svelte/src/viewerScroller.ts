import type { Attachment } from "svelte/attachments";

const SCROLLING_OVERFLOW = /^(auto|scroll|overlay)$/u;

export const scrollParentOf = (element: Element | null): HTMLElement | null => {
  if (element === null) return null;
  if (
    element instanceof HTMLElement &&
    SCROLLING_OVERFLOW.test(getComputedStyle(element).overflowY)
  ) {
    return element;
  }

  return scrollParentOf(element.parentElement);
};

export const scrollPageToTop: Attachment<HTMLElement> = (node) => {
  if (node.ownerDocument.location.hash !== "") return;

  scrollParentOf(node.parentElement)?.scrollTo({ top: 0, behavior: "instant" });
};

export const suppressOverflowAnchor = (scroller: HTMLElement) => {
  const previous = scroller.style.overflowAnchor;
  scroller.style.overflowAnchor = "none";

  return () => {
    scroller.style.overflowAnchor = previous;
  };
};
