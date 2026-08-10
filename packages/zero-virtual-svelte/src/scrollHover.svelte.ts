import { getContext, setContext, untrack } from "svelte";
import { on } from "svelte/events";

const SCROLL_HOVER_CONTEXT_KEY = "zero-virtual-scroll-hover";

interface PointerPosition {
  x: number;
  y: number;
}

interface ScrollHoverContext {
  containsPointer(node: Element): boolean;
}

export class ScrollHoverState implements ScrollHoverContext {
  #document: Document | null = null;
  #pointerPosition: PointerPosition | null = null;
  #scrolling = false;
  #target: Node | null = null;
  #revision = $state(0);

  constructor(getElement: () => HTMLElement | null) {
    $effect(() => {
      const element = getElement();
      if (!element) return;

      const view = element.ownerDocument.defaultView;
      if (!view) return;
      this.#document = element.ownerDocument;

      const capturePosition = (event: MouseEvent) => {
        this.#pointerPosition = { x: event.clientX, y: event.clientY };
        if (this.#scrolling) return;

        this.#target = event.target instanceof Node ? event.target : null;
      };
      const capturePointer = (event: PointerEvent) => {
        if (event.pointerType === "touch") {
          this.#clearPointer();
          return;
        }
        capturePosition(event);
      };
      const offPointerMove = on(element, "pointermove", capturePointer, { passive: true });
      const offPointerLeave = on(element, "pointerleave", this.#clearPointer, { passive: true });
      const offWheel = on(element, "wheel", capturePosition, { passive: true });
      const offBlur = on(view, "blur", this.#clearPointer);

      return () => {
        offPointerMove();
        offPointerLeave();
        offWheel();
        offBlur();
        this.#document = null;
        this.#clearPointer();
      };
    });
  }

  #clearPointer = () => {
    this.#pointerPosition = null;
    if (this.#target === null) return;

    this.#target = null;
    this.#publish();
  };

  invalidate = () => {
    this.#scrolling = true;
    this.#target = null;
    this.#publish();
  };

  cancel = () => {
    if (!this.#scrolling) return;

    this.#scrolling = false;
    this.#target = null;
    this.#publish();
  };

  reconcile = () => {
    this.#scrolling = false;
    this.#refreshTarget();
  };

  refresh = () => {
    if (this.#scrolling) return;
    this.#refreshTarget();
  };

  #refreshTarget() {
    const document = this.#document;
    const position = this.#pointerPosition;
    const target =
      document === null || position === null
        ? null
        : document.elementFromPoint(position.x, position.y);
    if (target === this.#target) return;

    this.#target = target;
    this.#publish();
  }

  #publish() {
    this.#revision = untrack(() => this.#revision) + 1;
  }

  containsPointer(node: Element) {
    void this.#revision;
    if (this.#target !== null && !this.#target.isConnected) this.#refreshTarget();
    return this.#target !== null && node.contains(this.#target);
  }
}

export const provideScrollHover = (getElement: () => HTMLElement | null) =>
  setContext(SCROLL_HOVER_CONTEXT_KEY, new ScrollHoverState(getElement));

export const useScrollHover = () =>
  getContext<ScrollHoverContext | undefined>(SCROLL_HOVER_CONTEXT_KEY);
