import { createSubscriber } from "svelte/reactivity";

const PINCH_ZOOM_SCALE_TOLERANCE = 0.01;
const KEYBOARD_MIN_HEIGHT = 1;
const FOCUS_SETTLE_MS = 350;

export interface ViewportFrameMeasurement {
  layoutHeight: number;
  height: number;
  offsetTop: number;
  keyboardHeight: number;
}

const SERVER_MEASUREMENT: ViewportFrameMeasurement = {
  layoutHeight: 0,
  height: 0,
  offsetTop: 0,
  keyboardHeight: 0,
};

const keyboardSignal = { observed: false, subscribers: 0 };

const layoutViewportHeight = () =>
  Math.max(window.innerHeight, document.documentElement.clientHeight);

const unzoomedVisualViewport = () => {
  const viewport = window.visualViewport;
  if (!viewport) return null;
  if (Math.abs(viewport.scale - 1) > PINCH_ZOOM_SCALE_TOLERANCE) return null;

  return viewport;
};

const editableFocused = () => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;

  return active.isContentEditable || active.matches("input, textarea, select");
};

const obscuredHeight = (viewport: VisualViewport) =>
  Math.max(0, layoutViewportHeight() - viewport.height);

const observeViewportResize = () => {
  const viewport = unzoomedVisualViewport();
  keyboardSignal.observed =
    viewport !== null && editableFocused() && obscuredHeight(viewport) >= KEYBOARD_MIN_HEIGHT;
};

const settleFocus = () => {
  if (!editableFocused()) keyboardSignal.observed = false;
};

export const measureViewportFrame = (): ViewportFrameMeasurement => {
  const layoutHeight = layoutViewportHeight();
  const viewport = unzoomedVisualViewport();
  const keyboardHeight =
    viewport !== null && keyboardSignal.observed && editableFocused()
      ? obscuredHeight(viewport)
      : 0;
  if (viewport === null || keyboardHeight < KEYBOARD_MIN_HEIGHT) {
    return { layoutHeight, height: layoutHeight, offsetTop: 0, keyboardHeight: 0 };
  }

  return {
    layoutHeight,
    height: viewport.height,
    offsetTop: Math.max(0, viewport.offsetTop),
    keyboardHeight,
  };
};

export class ViewportFrame {
  #subscribe = createSubscriber((update) => {
    keyboardSignal.subscribers += 1;
    const listeners = new AbortController();
    const { signal } = listeners;
    const settle: { timer: ReturnType<typeof setTimeout> | undefined } = { timer: undefined };
    const onViewportResize = () => {
      observeViewportResize();
      update();
    };
    const onFocusChange = () => {
      clearTimeout(settle.timer);
      settle.timer = setTimeout(() => {
        settleFocus();
        update();
      }, FOCUS_SETTLE_MS);
    };
    window.visualViewport?.addEventListener("resize", onViewportResize, { signal });
    window.visualViewport?.addEventListener("scroll", update, { signal });
    window.addEventListener("resize", onViewportResize, { signal });
    document.addEventListener("focusin", onFocusChange, { signal });
    document.addEventListener("focusout", onFocusChange, { signal });
    return () => {
      clearTimeout(settle.timer);
      listeners.abort();
      keyboardSignal.subscribers -= 1;
      if (keyboardSignal.subscribers === 0) keyboardSignal.observed = false;
    };
  });

  get measurement() {
    if (typeof window === "undefined") return SERVER_MEASUREMENT;

    this.#subscribe();
    return measureViewportFrame();
  }

  get height() {
    return this.measurement.height;
  }

  get offsetTop() {
    return this.measurement.offsetTop;
  }

  get keyboardHeight() {
    return this.measurement.keyboardHeight;
  }

  get keyboardOpen() {
    return this.keyboardHeight > 0;
  }
}

export const applyViewportFrame = (
  element: HTMLElement,
  { height, offsetTop, keyboardHeight }: ViewportFrameMeasurement,
) => {
  const keyboardOpen = keyboardHeight > 0;
  element.style.setProperty("--viewport-height", `${height}px`);
  element.style.setProperty("--viewport-offset-top", `${offsetTop}px`);
  element.style.setProperty(
    "--viewport-safe-bottom",
    keyboardOpen ? "0px" : "env(safe-area-inset-bottom, 0px)",
  );
  element.dataset.keyboard = keyboardOpen ? "open" : "closed";
};
