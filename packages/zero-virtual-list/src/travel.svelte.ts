import type { RunEdge } from "./run.svelte";
import { untrack } from "svelte";

export interface TravelOptions {
  getScrollElement: () => HTMLElement | null;
  suspended: () => boolean;
}

const KEY_EDGES: Record<string, RunEdge> = {
  ArrowDown: "end",
  PageDown: "end",
  End: "end",
  ArrowUp: "start",
  PageUp: "start",
  Home: "start",
};

export class Travel {
  #direction = $state<RunEdge | null>(null);

  constructor(options: TravelOptions) {
    $effect(() => {
      const scroller = options.getScrollElement();
      if (scroller === null) return;

      const held = { touchY: null as number | null };
      const onWheel = (event: WheelEvent) => {
        if (event.deltaY === 0) return;

        this.#direction = event.deltaY > 0 ? "end" : "start";
      };
      const onTouchStart = (event: TouchEvent) => {
        held.touchY = event.touches[0]?.clientY ?? null;
      };
      const onTouchMove = (event: TouchEvent) => {
        const current = event.touches[0]?.clientY;
        const previous = held.touchY;
        if (current === undefined || previous === null || current === previous) return;

        held.touchY = current;
        this.#direction = current < previous ? "end" : "start";
      };
      const onKeyDown = (event: KeyboardEvent) => {
        const edge = KEY_EDGES[event.key];
        if (edge === undefined) return;

        this.#direction = edge;
      };

      scroller.addEventListener("wheel", onWheel, { passive: true });
      scroller.addEventListener("touchstart", onTouchStart, { passive: true });
      scroller.addEventListener("touchmove", onTouchMove, { passive: true });
      scroller.addEventListener("keydown", onKeyDown, { passive: true });
      return () => {
        scroller.removeEventListener("wheel", onWheel);
        scroller.removeEventListener("touchstart", onTouchStart);
        scroller.removeEventListener("touchmove", onTouchMove);
        scroller.removeEventListener("keydown", onKeyDown);
      };
    });

    $effect(() => {
      if (!options.suspended()) return;

      untrack(() => {
        this.#direction = null;
      });
    });
  }

  get direction() {
    return this.#direction;
  }
}
