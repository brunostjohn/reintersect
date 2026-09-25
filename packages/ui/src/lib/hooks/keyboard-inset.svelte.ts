import { createSubscriber } from "svelte/reactivity";

const PINCH_ZOOM_SCALE_TOLERANCE = 0.01;

export class KeyboardInset {
  #subscribe = createSubscriber((update) => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const listeners = new AbortController();
    viewport.addEventListener("resize", update, { signal: listeners.signal });
    viewport.addEventListener("scroll", update, { signal: listeners.signal });
    return () => listeners.abort();
  });

  get current() {
    if (typeof window === "undefined") return 0;

    this.#subscribe();
    const viewport = window.visualViewport;
    if (!viewport) return 0;
    if (Math.abs(viewport.scale - 1) > PINCH_ZOOM_SCALE_TOLERANCE) return 0;

    const layoutHeight = Math.max(window.innerHeight, document.documentElement.clientHeight);
    return Math.max(0, layoutHeight - viewport.height - viewport.offsetTop);
  }

  get scrollPadding() {
    if (typeof window === "undefined") return 0;

    this.#subscribe();
    const viewport = window.visualViewport;
    if (!viewport) return 0;
    if (Math.abs(viewport.scale - 1) > PINCH_ZOOM_SCALE_TOLERANCE) return 0;

    const layoutHeight = Math.max(window.innerHeight, document.documentElement.clientHeight);
    return Math.max(0, layoutHeight - viewport.height);
  }

  get viewportOffsetTop() {
    if (typeof window === "undefined") return 0;

    this.#subscribe();
    const viewport = window.visualViewport;
    if (!viewport) return 0;
    if (Math.abs(viewport.scale - 1) > PINCH_ZOOM_SCALE_TOLERANCE) return 0;

    return Math.max(0, viewport.offsetTop);
  }
}
