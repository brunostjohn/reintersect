import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { on } from "svelte/events";

const CALM_VELOCITY_PX_PER_MS = 1.5;
const CALM_AFTER_MS = 120;
const MAX_VELOCITY_WINDOW_MS = 100;

interface ScrollCalmOptions {
  getElement: () => HTMLElement | null;
  ledger?: () => ScrollWriteLedger;
  onScrollCancel?: () => void;
  onScrollEnd?: () => void;
  onScrollStart?: () => void;
}

export class ScrollCalm {
  #calm = $state(true);

  constructor({
    getElement,
    ledger,
    onScrollCancel,
    onScrollEnd,
    onScrollStart,
  }: ScrollCalmOptions) {
    $effect(() => {
      const element = getElement();
      if (!element) return;

      const view = element.ownerDocument.defaultView;
      if (!view) return;

      const pending = {
        frame: 0,
        lastFastTime: 0,
        lastTime: performance.now(),
        lastTop: element.scrollTop,
        scrolling: false,
        timeout: 0,
      };

      const onScroll = () => {
        const now = performance.now();
        const elapsed = Math.min(now - pending.lastTime, MAX_VELOCITY_WINDOW_MS);
        const velocity =
          elapsed === 0 ? 0 : Math.abs(element.scrollTop - pending.lastTop) / elapsed;
        pending.lastTop = element.scrollTop;
        pending.lastTime = now;

        if (!pending.scrolling) {
          pending.scrolling = true;
          onScrollStart?.();
        }

        view.clearTimeout(pending.timeout);
        view.cancelAnimationFrame(pending.frame);
        pending.timeout = view.setTimeout(() => {
          pending.frame = view.requestAnimationFrame(() => {
            pending.scrolling = false;
            onScrollEnd?.();
            this.#calm = true;
          });
        }, CALM_AFTER_MS);

        if (velocity >= CALM_VELOCITY_PX_PER_MS) {
          pending.lastFastTime = now;
          this.#calm = false;
          return;
        }

        if (!this.#calm && now - pending.lastFastTime >= CALM_AFTER_MS) {
          this.#calm = true;
        }
      };

      const scrollTarget =
        element.ownerDocument.scrollingElement === element ? element.ownerDocument : element;
      const off = on(scrollTarget, "scroll", onScroll, { passive: true });
      const offLedger = ledger?.().subscribe((kind, offset) => {
        if (kind !== "programmatic") return;

        pending.lastTop = offset;
        pending.lastTime = performance.now();
      });
      return () => {
        off();
        offLedger?.();
        view.clearTimeout(pending.timeout);
        view.cancelAnimationFrame(pending.frame);
        if (pending.scrolling) {
          this.#calm = true;
          onScrollCancel?.();
        }
      };
    });
  }

  get calm() {
    return this.#calm;
  }
}
