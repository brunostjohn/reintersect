import type { RunesVirtualizer } from "@reintersect/virtual-svelte";
import type { CompositeRows } from "./composite.svelte";
import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { Lander } from "./lander";
import type { TargetFlow } from "./target.svelte";
import type { RowKey } from "./types";
import { recordedScrollTo, withPrependAnchor } from "@reintersect/virtual-svelte";
import { flushSync, untrack } from "svelte";

export interface RowFollowOptions {
  getScrollElement: () => HTMLElement | null;
  getListElement: () => HTMLElement | null;
  virtualizer: RunesVirtualizer<HTMLElement, HTMLElement>;
  lander: Pick<Lander, "active" | "land" | "cancel">;
  rows: Pick<CompositeRows<unknown>, "indexOfKey">;
  viewport: Pick<EffectiveViewport, "height" | "scrollPaddingEnd">;
  insetBottom: () => number;
  sizeOfIndex: (index: number) => number;
  target: Pick<
    TargetFlow<unknown, unknown>,
    "followingKey" | "navigationPending" | "recordInteraction"
  >;
}

export class RowFollow {
  readonly #options: RowFollowOptions;

  constructor(options: RowFollowOptions) {
    this.#options = options;

    $effect(() => {
      const offset = this.#offset();
      untrack(() => this.#pin(offset));
    });
    $effect(() => {
      const element = options.getScrollElement();
      const list = options.getListElement();
      if (element === null || list === null) return;

      const observer = new ResizeObserver(() => this.sync());
      observer.observe(element);
      observer.observe(list);
      return () => observer.disconnect();
    });
    $effect(() => {
      const observed = { offset: options.getScrollElement()?.scrollTop ?? 0 };
      return options.virtualizer.ledger.subscribe((kind, offset) => {
        const previous = observed.offset;
        observed.offset = offset;
        if (kind !== "user" || offset === previous) return;

        const scroller = options.getScrollElement();
        if (this.active && scroller !== null) {
          const maxOffset = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          if (previous > maxOffset && Math.abs(offset - maxOffset) < 1) return;
        }
        options.target.recordInteraction();
      });
    });
  }

  get active() {
    return this.#options.target.followingKey !== null;
  }

  land({ key, smooth = false }: { key: RowKey; smooth?: boolean }) {
    if (this.#options.target.followingKey !== key) return false;

    if (smooth && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === false) {
      this.#options.lander.land({
        target: () => this.#offset(),
        smooth: true,
        shouldPreempt: (event) =>
          !(
            event.target instanceof Element &&
            event.target.closest('[contenteditable="true"], textarea')
          ),
        onStable: () => this.#options.lander.cancel(),
        onDone: (outcome) => {
          if (outcome === "preempted") this.#options.target.recordInteraction();
        },
      });
      flushSync();
    } else {
      flushSync();
      this.sync();
    }
    return true;
  }

  mutate = (mutate: () => void) => {
    const { target, virtualizer } = this.#options;
    if (this.active && !target.navigationPending) {
      mutate();
      flushSync();
      this.sync();
      return;
    }
    if (virtualizer.scrollElement === null) {
      mutate();
      return;
    }

    withPrependAnchor({
      virtualizer,
      ledger: virtualizer.ledger,
      mutate: () => {
        mutate();
        flushSync();
      },
    });
  };

  sync() {
    this.#pin(this.#offset());
  }

  #offset() {
    const { target, rows, virtualizer, viewport, sizeOfIndex, insetBottom } = this.#options;
    const key = target.followingKey;
    if (key === null || target.navigationPending) return null;

    const index = rows.indexOfKey(key);
    if (index === undefined) return null;

    void virtualizer.totalSize;
    const start = virtualizer.startOfIndex(index);
    if (start === null) return null;

    const element = this.#options.getScrollElement();
    if (element === null) return null;

    const offset =
      start +
      sizeOfIndex(index) -
      viewport.height +
      Math.max(viewport.scrollPaddingEnd, insetBottom());
    return Math.max(0, Math.min(offset, element.scrollHeight - element.clientHeight));
  }

  #pin(target: number | null) {
    if (this.#options.lander.active) return;

    const element = this.#options.getScrollElement();
    if (element === null || target === null) return;

    if (Math.abs(element.scrollTop - target) < 1) return;

    recordedScrollTo({ ledger: this.#options.virtualizer.ledger, element, target });
  }
}
