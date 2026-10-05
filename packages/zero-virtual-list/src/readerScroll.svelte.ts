import type { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import type { ReaderScrollPosition } from "./types";
import { observeTargetInput } from "./targetInput";

interface ReaderScrollOptions {
  getScrollElement: () => HTMLElement | null;
  ledger: ScrollWriteLedger;
}

const READER_GESTURE_MS = 700;

export class ReaderScroll {
  #position = $state.raw<ReaderScrollPosition | null>(null);

  constructor(options: ReaderScrollOptions) {
    $effect(() => {
      const element = options.getScrollElement();
      if (element === null) return;

      const input = { until: 0, offset: element.scrollTop };
      const detachInput = observeTargetInput({
        element,
        onInteraction: () => {
          input.until = performance.now() + READER_GESTURE_MS;
        },
      });
      const detachLedger = options.ledger.subscribe((kind, offset) => {
        const from = input.offset;
        input.offset = offset;
        if (kind !== "user" || Math.abs(offset - from) < 0.5) return;
        if (performance.now() > input.until) return;

        input.until = performance.now() + READER_GESTURE_MS;
        this.#position = { from, to: offset };
      });
      return () => {
        detachInput?.();
        detachLedger();
      };
    });
  }

  get position() {
    return this.#position;
  }
}
