import type { Attachment } from "svelte/attachments";
import { Array } from "effect";
import { on } from "svelte/events";

const FRAME_SELECTOR = "[data-integration-block]";

const CONTAINED_KEYS = ["Enter", "Escape"];

const COMPOSITION_EVENTS = ["compositionstart", "compositionupdate", "compositionend"] as const;

const isDragOrDrop = (event: Event) => event.type.startsWith("drag") || event.type === "drop";

export const stopsIntegrationBlockEvent = (event: Event) =>
  !isDragOrDrop(event) &&
  event.target instanceof Element &&
  event.target.closest(FRAME_SELECTOR) !== null;

export const containIntegrationBlockEvents: Attachment<HTMLElement> = (element) => {
  const detach = [
    on(element, "keydown", (event) => {
      if (Array.contains(CONTAINED_KEYS, event.key)) event.stopPropagation();
    }),
    ...Array.map(COMPOSITION_EVENTS, (type) =>
      on(element, type, (event) => event.stopPropagation()),
    ),
  ];

  return () => {
    for (const stop of detach) stop();
  };
};

export const reportRenderError = (error: unknown) => globalThis.reportError?.(error);
