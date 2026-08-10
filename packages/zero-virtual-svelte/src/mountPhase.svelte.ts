import type { VirtualRow } from "@reintersect/zero-virtual/core";
import { untrack } from "svelte";

const MOUNT_OVERSCAN_MIN_PX = 400;
const PROMOTE_ROWS_PER_FRAME = 12;

interface MountRange {
  from: number;
  to: number;
}

export interface MountPhaseOptions {
  items: () => readonly VirtualRow<unknown>[];
  estimateSize: () => (index: number) => number;
  spaceBefore: () => number;
  targetOffset: () => number;
  viewportHeight: () => number;
  listContext?: () => unknown;
  permalink?: () => string | null | undefined;
}

const fullSpan = (items: readonly VirtualRow<unknown>[]) => ({
  from: items[0]?.index ?? 0,
  to: items[items.length - 1]?.index ?? 0,
});

export class MountPhase {
  #options: MountPhaseOptions;
  #range = $state.raw<MountRange | null | "unset">("unset");
  #frame = 0;
  #tick: ReturnType<typeof setTimeout> | undefined;

  constructor(options: MountPhaseOptions) {
    this.#options = options;

    let lastContext = JSON.stringify(untrack(() => options.listContext?.() ?? null));
    if (untrack(() => options.permalink?.())) {
      this.#range = null;
    } else {
      const initialItems = untrack(options.items);
      if (initialItems.length > 0) {
        this.#range = untrack(() => this.#initialRange(initialItems));
      }
    }

    $effect.pre(() => {
      const context = JSON.stringify(options.listContext?.() ?? null);
      if (context === lastContext) return;
      lastContext = context;
      this.#range = "unset";
    });

    $effect.pre(() => {
      if (this.#range === null) return;
      if (!options.permalink?.()) return;
      this.#range = null;
    });

    $effect.pre(() => {
      if (this.#range !== "unset") return;
      const items = options.items();
      if (items.length === 0) return;
      this.#range = untrack(() => this.#initialRange(items));
    });

    $effect(() => {
      if (this.#range === "unset" || this.#range === null) return;
      this.#schedulePromotion();
      return () => {
        cancelAnimationFrame(this.#frame);
        clearTimeout(this.#tick);
      };
    });
  }

  mounted(index: number) {
    const range = this.#range;
    if (range === null) return true;
    if (range === "unset") return false;
    return index >= range.from && index <= range.to;
  }

  #initialRange(items: readonly VirtualRow<unknown>[]): MountRange | null {
    const estimate = untrack(this.#options.estimateSize);
    const spaceBefore = untrack(this.#options.spaceBefore);
    const viewportHeight = untrack(this.#options.viewportHeight);

    let total = spaceBefore;
    for (const item of items) total += estimate(item.index);
    const target = Math.min(Math.max(untrack(this.#options.targetOffset), 0), total);
    const overscan = Math.max(MOUNT_OVERSCAN_MIN_PX, 2 * viewportHeight);
    const lo = target - overscan;
    const hi = target + viewportHeight + overscan;

    let offset = spaceBefore;
    let from: number | null = null;
    let to: number | null = null;
    for (const item of items) {
      const height = estimate(item.index);
      if (offset + height > lo && offset < hi) {
        from ??= item.index;
        to = item.index;
      }
      offset += height;
    }

    if (from === null || to === null) return fullSpan(items);
    const span = fullSpan(items);
    if (from <= span.from && to >= span.to) return null;
    return { from, to };
  }

  #schedulePromotion() {
    this.#frame = requestAnimationFrame(() => {
      this.#tick = setTimeout(() => {
        const range = this.#range;
        if (range === "unset" || range === null) return;

        const items = untrack(this.#options.items);
        const span = fullSpan(items);
        if (range.from > span.to || range.to < span.from) {
          this.#range = untrack(() => this.#initialRange(items));
          return;
        }
        const from = Math.max(span.from, range.from - PROMOTE_ROWS_PER_FRAME);
        const to = Math.min(span.to, range.to + PROMOTE_ROWS_PER_FRAME);
        this.#range = from <= span.from && to >= span.to ? null : { from, to };
      });
    });
  }
}
