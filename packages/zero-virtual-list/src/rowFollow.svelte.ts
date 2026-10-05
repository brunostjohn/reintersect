import type { RunesVirtualizer } from "@reintersect/virtual-svelte";
import type { CompositeRows } from "./composite.svelte";
import type { EffectiveViewport } from "./effectiveViewport.svelte";
import type { Lander } from "./lander";
import type { TargetFlow } from "./target.svelte";
import type { RowKey } from "./types";
import { recordedScrollTo, withPrependAnchor } from "@reintersect/virtual-svelte";
import { flushSync, untrack } from "svelte";
import { FollowGlide } from "./followGlide";

export interface RowFollowOptions {
  getScrollElement: () => HTMLElement | null;
  getListElement: () => HTMLElement | null;
  virtualizer: RunesVirtualizer<HTMLElement, HTMLElement>;
  lander: Pick<Lander, "active" | "cancel">;
  rows: Pick<CompositeRows<unknown>, "indexOfKey">;
  viewport: Pick<EffectiveViewport, "height" | "scrollPaddingEnd">;
  insetBottom: () => number;
  sizeOfIndex: (index: number) => number;
  target: Pick<TargetFlow<unknown, unknown>, "followingKey" | "navigationPending">;
}

export class RowFollow {
  readonly #options: RowFollowOptions;
  readonly #glide: FollowGlide;

  constructor(options: RowFollowOptions) {
    this.#options = options;
    this.#glide = new FollowGlide({
      ledger: () => options.virtualizer.ledger,
      allowed: () => this.active && !options.target.navigationPending && !options.lander.active,
      target: () => this.#offset(),
    });
    $effect(() => () => this.#glide.stop());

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
  }

  get active() {
    return this.#options.target.followingKey !== null;
  }

  land({ key, smooth = false }: { key: RowKey; smooth?: boolean }) {
    if (this.#options.target.followingKey !== key) return false;

    this.#options.lander.cancel();
    this.#pin(this.#offset(), smooth);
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

  #pin(target: number | null, smooth = true) {
    if (this.#options.lander.active) return;

    const element = this.#options.getScrollElement();
    if (element === null || target === null) {
      this.#glide.stop();
      return;
    }

    if (Math.abs(element.scrollTop - target) < 1) return;

    if (smooth && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === false) {
      this.#glide.start(element);
      return;
    }

    this.#glide.stop();
    recordedScrollTo({ ledger: this.#options.virtualizer.ledger, element, target });
  }
}
