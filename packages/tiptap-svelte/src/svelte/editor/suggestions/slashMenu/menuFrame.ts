import { fallbackClientRect } from "#svelte/editor/suggestions/floatingPosition.ts";

export const SLASH_MENU_FRAME_SELECTOR = "[data-slash-menu-frame]";

export const SLASH_MENU_FRAME_WIDTH_PROPERTY = "--slash-menu-frame-width";

export const SLASH_MENU_WIDTH_CLASS = "w-[max(18rem,var(--slash-menu-frame-width,22rem))]";

export const EDITOR_SLASH_MENU_MAX_WIDTH_PX = 640;

interface SlashMenuAnchorOptions {
  readonly dom: HTMLElement;
  readonly caret: DOMRect | null;
}

const frameOf = (dom: HTMLElement) => dom.closest<HTMLElement>(SLASH_MENU_FRAME_SELECTOR);

export const slashMenuAnchor = ({ dom, caret }: SlashMenuAnchorOptions) => {
  const frame = frameOf(dom);

  if (frame) return frame.getBoundingClientRect();
  if (caret === null) return fallbackClientRect();

  const { left, width } = dom.getBoundingClientRect();

  return new DOMRect(left, caret.top, width, caret.height);
};

export const slashMenuFrameWidth = (dom: HTMLElement) => {
  const frame = frameOf(dom);

  if (frame) return `${frame.getBoundingClientRect().width}px`;

  return `${Math.min(dom.getBoundingClientRect().width, EDITOR_SLASH_MENU_MAX_WIDTH_PX)}px`;
};
