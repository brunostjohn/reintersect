import { recordedScrollTo, type ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";

const OVERLAY_PIN_CONTEXT_KEY = "zero-virtual-overlay-pin";

export const OVERLAY_PIN_VIEW_MARGIN_PX = 200;

const WRITE_EPSILON_PX = 0.5;

export interface OverlayPinRuntime {
  getScrollElement: () => HTMLElement | null;
  ledger: ScrollWriteLedger;
  scrollMargin: () => number;
}

export interface OverlayPinOptions {
  top: () => number | null;
  active: () => boolean;
}

interface PinBaseline {
  top: number;
  scrollTop: number;
}

export class OverlayPin {
  #baseline: PinBaseline | null = null;

  constructor(runtime: OverlayPinRuntime, options: OverlayPinOptions) {
    $effect(() => {
      if (!options.active()) return;

      const scroller = runtime.getScrollElement();
      if (scroller === null) return;

      return on(scroller, "scroll", () => {
        const top = options.top();
        this.#baseline = top === null ? null : { top, scrollTop: scroller.scrollTop };
      });
    });

    $effect(() => {
      const active = options.active();
      const top = options.top();
      const scroller = runtime.getScrollElement();
      if (!active || top === null || scroller === null) {
        this.#baseline = null;
        return;
      }

      const baseline = this.#baseline;
      this.#baseline = { top, scrollTop: scroller.scrollTop };
      if (baseline === null || baseline.top === top) return;

      const viewportY = runtime.scrollMargin() + baseline.top - baseline.scrollTop;
      const inView =
        viewportY >= -OVERLAY_PIN_VIEW_MARGIN_PX &&
        viewportY <= scroller.clientHeight + OVERLAY_PIN_VIEW_MARGIN_PX;
      if (!inView) return;

      const desired = baseline.scrollTop + (top - baseline.top);
      const maxOffset = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const target = Math.max(0, Math.min(desired, maxOffset));
      if (Math.abs(target - scroller.scrollTop) <= WRITE_EPSILON_PX) return;

      recordedScrollTo({ ledger: runtime.ledger, element: scroller, target });
      this.#baseline = { top, scrollTop: scroller.scrollTop };
    });
  }
}

export const provideOverlayPin = (runtime: OverlayPinRuntime) =>
  setContext(OVERLAY_PIN_CONTEXT_KEY, runtime);

export const useOverlayPin = (options: OverlayPinOptions) => {
  const runtime = getContext<OverlayPinRuntime | undefined>(OVERLAY_PIN_CONTEXT_KEY);
  return runtime === undefined ? undefined : new OverlayPin(runtime, options);
};
