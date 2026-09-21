import type { TTL } from "@reintersect/database/zero";
import { on } from "svelte/events";

export const INTENT_PREFETCH_TTL = "2m" satisfies TTL;

export const usePrefetchIntent = (onIntent?: () => void) => {
  let hovered = $state(false);
  let focused = $state(false);
  let touching = $state(false);

  return {
    get active() {
      return hovered || focused || touching;
    },
    attach: (element: HTMLElement) => {
      const controller = new AbortController();
      const options = { signal: controller.signal };
      on(
        element,
        "pointerdown",
        (event) => {
          if (event.pointerType !== "touch" || !event.isPrimary || event.button !== 0) return;

          touching = true;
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
        () => {
          hovered = false;
        },
        options,
      );
      on(
        element,
        "pointerup",
        (event) => {
          if (event.pointerType !== "touch" || !event.isPrimary) return;

          touching = false;
        },
        options,
      );
      on(
        element,
        "pointercancel",
        (event) => {
          hovered = false;
          if (event.pointerType === "touch" && event.isPrimary) touching = false;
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
        touching = false;
      };
    },
  };
};
