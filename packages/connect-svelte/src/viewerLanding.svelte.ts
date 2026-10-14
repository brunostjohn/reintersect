import type { RunesVirtualizer } from "@reintersect/virtual-svelte";
import type { ViewerListTarget } from "./types";
import { recordedScrollTo } from "@reintersect/virtual-svelte";
import { on } from "svelte/events";
import { landingOffset, rowInViewport } from "./viewerPages";

const STABLE_FRAMES = 3;

const MAX_FRAMES = 90;

const ABANDON_GESTURES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export interface ViewerLandingOptions {
  readonly virtualizer: RunesVirtualizer<HTMLElement, HTMLElement>;
  readonly scrollElement: () => HTMLElement | null;
  readonly indexOfKey: (key: string) => number;
  readonly sizeOfIndex: (index: number) => number;
  readonly initialLandedKey: string | null;
}

export class ViewerLanding {
  readonly #options: ViewerLandingOptions;
  #target = $state.raw<ViewerListTarget | null>(null);
  #landedKey = $state<string | null>(null);

  constructor(options: ViewerLandingOptions) {
    this.#options = options;
    this.#landedKey = options.initialLandedKey;

    $effect(() => {
      const target = this.#target;
      const scroller = options.scrollElement();
      if (target === null || scroller === null) return;

      const progress = { frame: 0, stable: 0, handle: 0 };
      const finish = () => this.#finish(target);
      const step = () => {
        if (options.indexOfKey(target.key) < 0) {
          finish();
          return;
        }

        const offset = this.#offsetOf(target, scroller);
        const settled = offset !== null && Math.abs(scroller.scrollTop - offset) < 1;

        if (offset !== null && !settled) {
          recordedScrollTo({
            ledger: options.virtualizer.ledger,
            element: scroller,
            target: offset,
          });
        }

        progress.stable = settled ? progress.stable + 1 : 0;
        progress.frame += 1;
        if (progress.stable >= STABLE_FRAMES || progress.frame >= MAX_FRAMES) {
          finish();
          return;
        }

        progress.handle = requestAnimationFrame(step);
      };

      progress.handle = requestAnimationFrame(step);
      const releases = ABANDON_GESTURES.map((gesture) =>
        on(scroller, gesture, finish, { passive: true }),
      );

      return () => {
        cancelAnimationFrame(progress.handle);
        for (const release of releases) release();
      };
    });
  }

  get active() {
    return this.#target !== null;
  }

  get landedKey() {
    return this.#landedKey;
  }

  arrive(target: ViewerListTarget) {
    const scroller = this.#options.scrollElement();
    if (target.placement !== "end" && scroller !== null && this.#inView(target, scroller)) {
      this.#finish(target);
      return;
    }

    this.#target = target;
    this.#landedKey = null;
  }

  #rowOf(target: ViewerListTarget) {
    const index = this.#options.indexOfKey(target.key);
    const start = index < 0 ? null : this.#options.virtualizer.startOfIndex(index);

    return start === null ? null : { start, size: this.#options.sizeOfIndex(index) };
  }

  #inView(target: ViewerListTarget, scroller: HTMLElement) {
    const row = this.#rowOf(target);

    return (
      row !== null &&
      rowInViewport({ ...row, offset: scroller.scrollTop, viewport: scroller.clientHeight })
    );
  }

  #offsetOf(target: ViewerListTarget, scroller: HTMLElement) {
    const row = this.#rowOf(target);
    if (row === null) return null;

    return landingOffset({
      target,
      ...row,
      viewport: scroller.clientHeight,
      max: scroller.scrollHeight - scroller.clientHeight,
    });
  }

  #finish(target: ViewerListTarget) {
    this.#target = null;
    this.#landedKey = target.placement === "center" ? target.key : null;
  }
}
