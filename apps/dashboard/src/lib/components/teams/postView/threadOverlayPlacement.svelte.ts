import type { OverlayGeometry } from "$lib/components/zero";
import type { ThreadComposerSlot } from "./threadComposerState.svelte";
import { untrack } from "svelte";

interface ThreadOverlayPlacementOptions {
  geometry: () => OverlayGeometry;
  slot: () => ThreadComposerSlot | undefined;
  engaged: () => boolean;
}

interface SlotOffsets {
  element: HTMLElement;
  top: number;
  left: number;
  width: number;
}

interface OverlayPosition {
  top: number;
  left: number;
  width: number;
}

const sameOffsets = (previous: SlotOffsets | null, next: SlotOffsets) =>
  previous !== null &&
  previous.element === next.element &&
  previous.top === next.top &&
  previous.left === next.left &&
  previous.width === next.width;

export class ThreadOverlayPlacement {
  #options: ThreadOverlayPlacementOptions;
  #slotOffsets = $state.raw<SlotOffsets | null>(null);
  #lastPosition = $state.raw<OverlayPosition | null>(null);
  #live: OverlayPosition | null;
  #position: OverlayPosition | null;

  constructor(options: ThreadOverlayPlacementOptions) {
    this.#options = options;
    this.#live = $derived.by(() => {
      const slot = this.#options.slot();
      const offsets = this.#slotOffsets;
      if (slot === undefined || offsets === null || offsets.element !== slot.element) return null;

      const rowTop = this.#options.geometry().topOf(slot.rowKey);
      if (rowTop === null) return null;

      return { top: rowTop + offsets.top, left: offsets.left, width: offsets.width };
    });
    this.#position = $derived.by(() => {
      const live = this.#live;
      if (live !== null) return live;

      return this.#options.engaged() ? this.#lastPosition : null;
    });

    $effect(() => {
      const slot = this.#options.slot();
      if (slot === undefined) return;

      const measure = () => {
        const next = {
          element: slot.element,
          top: slot.element.offsetTop,
          left: slot.element.offsetLeft,
          width: slot.element.offsetWidth,
        };
        untrack(() => {
          if (!sameOffsets(this.#slotOffsets, next)) this.#slotOffsets = next;
        });
      };

      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(slot.element);
      const row = slot.element.offsetParent;
      if (row instanceof HTMLElement) observer.observe(row);
      return () => observer.disconnect();
    });
    $effect(() => {
      const live = this.#live;
      if (live !== null) this.#lastPosition = live;
    });
  }

  get visible() {
    return this.#position !== null;
  }

  get top() {
    return this.#position?.top ?? 0;
  }

  get left() {
    return this.#position?.left ?? 0;
  }

  get width() {
    return this.#position?.width ?? 0;
  }
}
