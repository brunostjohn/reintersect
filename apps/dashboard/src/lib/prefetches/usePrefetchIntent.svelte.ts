import type { TTL } from "@reintersect/database/zero";
import { on } from "svelte/events";

export const INTENT_PREFETCH_TTL = "2m" satisfies TTL;

export const usePrefetchIntent = (onIntent?: () => void) => {
  let hovered = $state(false);
  let focused = $state(false);
  let pressed = $state(false);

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

          pressed = true;
          onIntent?.();
        },
        options,
      );
      on(
        element,
        "pointerenter",
        (event) => {
          if (event.pointerType === "touch") return;

          hovered = true;
          onIntent?.();
        },
        options,
      );
      on(
        element,
        "pointerleave",
        (event) => {
          hovered = false;
          if (event.isPrimary) pressed = false;
        },
        options,
      );
      on(
        element,
        "pointerup",
        (event) => {
          if (!event.isPrimary) return;

          pressed = false;
        },
        options,
      );
      on(
        element,
        "pointercancel",
        (event) => {
          hovered = false;
          if (event.isPrimary) pressed = false;
        },
        options,
      );
      on(
        element,
        "focusin",
        () => {
          focused = true;
          onIntent?.();
        },
        options,
      );
      on(
        element,
        "focusout",
        (event) => {
          focused = event.relatedTarget instanceof Node && element.contains(event.relatedTarget);
        },
        options,
      );

      return () => {
        controller.abort();
        hovered = false;
        focused = false;
        pressed = false;
      };
    },
  };
};
