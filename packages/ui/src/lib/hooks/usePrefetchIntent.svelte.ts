import { on } from "svelte/events";

export interface PrefetchIntentBudget {
  readonly claim: (revoke: () => void) => () => void;
}

export interface PrefetchIntentOptions {
  readonly onIntent?: () => void;
  readonly restMs?: number;
  readonly budget?: PrefetchIntentBudget;
}

interface IntentSlot {
  rest: ReturnType<typeof setTimeout> | undefined;
  release: (() => void) | undefined;
}

const NO_RELEASE = () => undefined;

export class PrefetchIntentLeases implements PrefetchIntentBudget {
  readonly #capacity: number;
  readonly #leases = new Set<() => void>();

  constructor(capacity: number) {
    this.#capacity = capacity;
  }

  claim = (revoke: () => void) => {
    const lease = () => revoke();
    this.#leases.add(lease);

    for (const oldest of this.#leases) {
      if (this.#leases.size <= this.#capacity) break;

      this.#leases.delete(oldest);
      oldest();
    }

    return () => {
      this.#leases.delete(lease);
    };
  };
}

export const usePrefetchIntent = ({ onIntent, restMs = 0, budget }: PrefetchIntentOptions = {}) => {
  let hovered = $state(false);
  let focused = $state(false);
  let pressed = $state(false);
  const slot: IntentSlot = { rest: undefined, release: undefined };

  const cancelRest = () => {
    clearTimeout(slot.rest);
    slot.rest = undefined;
  };

  const revoke = () => {
    slot.release = undefined;
    cancelRest();
    hovered = false;
    focused = false;
    pressed = false;
  };

  const settle = () => {
    const active = hovered || focused || pressed;

    if (active && slot.release === undefined) slot.release = budget?.claim(revoke) ?? NO_RELEASE;
    if (active || slot.release === undefined) return;

    slot.release();
    slot.release = undefined;
  };

  const hover = () => {
    cancelRest();
    hovered = true;
    settle();
    onIntent?.();
  };

  return {
    get active() {
      return hovered || focused || pressed;
    },
    attach: (element: HTMLElement) => {
      const controller = new AbortController();
      const options = { signal: controller.signal };
      on(
        element,
        "pointerdown",
        (event) => {
          if (!event.isPrimary || event.button !== 0) return;

          cancelRest();
          pressed = true;
          settle();
          onIntent?.();
        },
        options,
      );
      on(
        element,
        "pointerenter",
        (event) => {
          if (event.pointerType === "touch" || restMs > 0) return;

          hover();
        },
        options,
      );
      on(
        element,
        "pointermove",
        (event) => {
          if (restMs === 0 || hovered || event.pointerType === "touch") return;
          if (event.movementX === 0 && event.movementY === 0) return;

          cancelRest();
          slot.rest = setTimeout(hover, restMs);
        },
        options,
      );
      on(
        element,
        "pointerleave",
        (event) => {
          cancelRest();
          hovered = false;
          if (event.isPrimary) pressed = false;
          settle();
        },
        options,
      );
      on(
        element,
        "pointerup",
        (event) => {
          if (!event.isPrimary) return;

          pressed = false;
          settle();
        },
        options,
      );
      on(
        element,
        "pointercancel",
        (event) => {
          cancelRest();
          hovered = false;
          if (event.isPrimary) pressed = false;
          settle();
        },
        options,
      );
      on(
        element,
        "focusin",
        () => {
          focused = true;
          settle();
          onIntent?.();
        },
        options,
      );
      on(
        element,
        "focusout",
        (event) => {
          focused = event.relatedTarget instanceof Node && element.contains(event.relatedTarget);
          settle();
        },
        options,
      );

      return () => {
        controller.abort();
        cancelRest();
        hovered = false;
        focused = false;
        pressed = false;
        settle();
      };
    },
  };
};
