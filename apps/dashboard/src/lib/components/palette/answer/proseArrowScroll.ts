import type { Attachment } from "svelte/attachments";
import { prefersReducedMotion } from "svelte/motion";

const PROSE_SCROLL_STEP_PX = 48;

const ARROW_DIRECTIONS = new Map<string, 1 | -1>([
  ["ArrowDown", 1],
  ["ArrowUp", -1],
]);

interface ProseStepOptions {
  readonly prose: Element;
  readonly viewport: Element;
  readonly direction: 1 | -1;
}

const proseStep = ({ prose, viewport, direction }: ProseStepOptions) => {
  const proseBox = prose.getBoundingClientRect();
  const viewportBox = viewport.getBoundingClientRect();
  const hidden =
    direction > 0 ? proseBox.bottom - viewportBox.bottom : viewportBox.top - proseBox.top;

  return hidden > 1 ? direction * Math.min(PROSE_SCROLL_STEP_PX, hidden) : 0;
};

export const scrollProseWithArrows: Attachment<HTMLElement> = (prose) => {
  const root = prose.closest("[data-command-root]");
  const viewport = prose.closest("[data-scroll-area-viewport]");

  if (!(root && viewport)) return;

  const handle = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (prose.getAttribute("aria-selected") !== "true") return;

    const direction = ARROW_DIRECTIONS.get(event.key);

    if (direction === undefined) return;

    const top = proseStep({ prose, viewport, direction });

    if (top === 0) return;

    event.preventDefault();
    event.stopPropagation();
    viewport.scrollBy({ top, behavior: prefersReducedMotion.current ? "auto" : "smooth" });
  };

  root.addEventListener("keydown", handle, { capture: true });

  return () => root.removeEventListener("keydown", handle, { capture: true });
};
