import { createSubscriber } from "svelte/reactivity";

const PINCH_ZOOM_SCALE_TOLERANCE = 0.01;
const KEYBOARD_MIN_HEIGHT = 1;
const VIEWPORT_FOCUS_SETTLE_MS = 350;
const TAP_CLICK_GRACE_MS = 100;
export const VIEWPORT_FRAME_TRANSITION_MS = 250;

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
const focusHold: {
  measurement: ViewportFrameMeasurement | null;
  published: ViewportFrameMeasurement | null;
} = { measurement: null, published: null };

const layoutViewportHeight = () =>
  Math.max(window.innerHeight, document.documentElement.clientHeight);

const unzoomedVisualViewport = () => {
  const viewport = window.visualViewport;
  if (!viewport) return null;
  if (Math.abs(viewport.scale - 1) > PINCH_ZOOM_SCALE_TOLERANCE) return null;

  return viewport;
};

const isEditable = (element: EventTarget | null) =>
  element instanceof HTMLElement &&
  (element.isContentEditable || element.matches("input, textarea, select"));

const editableFocused = () => isEditable(document.activeElement);

const obscuredHeight = (viewport: VisualViewport) =>
  Math.max(0, layoutViewportHeight() - viewport.height);

const observeViewportResize = () => {
  const viewport = unzoomedVisualViewport();
  keyboardSignal.observed =
    viewport !== null && editableFocused() && obscuredHeight(viewport) >= KEYBOARD_MIN_HEIGHT;
};

const settleFocus = () => {
  focusHold.measurement = null;
  if (!editableFocused()) keyboardSignal.observed = false;
};

const holdFrameAcrossFocusLoss = () => {
  if (focusHold.measurement !== null) return;
  if (!(focusHold.published && focusHold.published.keyboardHeight > 0)) return;

  focusHold.measurement = focusHold.published;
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
    offsetTop: Math.max(0, window.scrollY || viewport.offsetTop),
    keyboardHeight,
  };
};

export class ViewportFrame {
  #subscribe = createSubscriber((update) => {
    keyboardSignal.subscribers += 1;
    const listeners = new AbortController();
    const { signal } = listeners;
    const settle: { timer: ReturnType<typeof setTimeout> | undefined } = { timer: undefined };
    const pan = { frame: 0, until: 0, scrollY: window.scrollY };
    const followNativePan = () => {
      if (pan.scrollY !== window.scrollY) {
        pan.scrollY = window.scrollY;
        update();
      }
      if (performance.now() < pan.until) pan.frame = requestAnimationFrame(followNativePan);
    };
    const onViewportResize = () => {
      observeViewportResize();
      update();
      cancelAnimationFrame(pan.frame);
      pan.until = performance.now() + VIEWPORT_FOCUS_SETTLE_MS;
      pan.frame = requestAnimationFrame(followNativePan);
    };
    const onFocusChange = () => {
      clearTimeout(settle.timer);
      settle.timer = setTimeout(() => {
        settleFocus();
        update();
      }, VIEWPORT_FOCUS_SETTLE_MS);
    };
    const tap: { pending: boolean; grace: ReturnType<typeof setTimeout> | undefined } = {
      pending: false,
      grace: undefined,
    };
    const releaseHold = () => {
      clearTimeout(tap.grace);
      tap.pending = false;
      if (focusHold.measurement === null) return;

      focusHold.measurement = null;
      update();
    };
    const onTouchStart = () => {
      clearTimeout(tap.grace);
      tap.pending = true;
    };
    const onTouchEnd = () => {
      clearTimeout(tap.grace);
      tap.grace = setTimeout(() => {
        tap.pending = false;
      }, TAP_CLICK_GRACE_MS);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (tap.pending && isEditable(event.target)) holdFrameAcrossFocusLoss();
      onFocusChange();
    };
    window.visualViewport?.addEventListener("resize", onViewportResize, { signal });
    window.visualViewport?.addEventListener("scroll", update, { signal });
    window.addEventListener("resize", onViewportResize, { signal });
    window.addEventListener("scroll", update, { signal });
    document.addEventListener("focusin", onFocusChange, { signal });
    document.addEventListener("focusout", onFocusOut, { signal });
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true, signal });
    document.addEventListener("touchend", onTouchEnd, { capture: true, passive: true, signal });
    document.addEventListener("touchmove", releaseHold, { capture: true, passive: true, signal });
    document.addEventListener("touchcancel", releaseHold, { capture: true, passive: true, signal });
    document.addEventListener("click", releaseHold, { capture: true, signal });
    return () => {
      clearTimeout(settle.timer);
      clearTimeout(tap.grace);
      cancelAnimationFrame(pan.frame);
      listeners.abort();
      keyboardSignal.subscribers -= 1;
      if (keyboardSignal.subscribers === 0) {
        keyboardSignal.observed = false;
        focusHold.measurement = null;
        focusHold.published = null;
      }
    };
  });

  get measurement() {
    if (typeof window === "undefined") return SERVER_MEASUREMENT;

    this.#subscribe();
    focusHold.published = focusHold.measurement ?? measureViewportFrame();
    return focusHold.published;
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
