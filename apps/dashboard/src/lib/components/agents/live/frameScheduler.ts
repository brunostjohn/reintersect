import type { FrameScheduler } from "./types";
import { on } from "svelte/events";

interface FrameSchedulerOptions {
  run: () => void;
  requestFrame?: (callback: () => void) => number;
  cancelFrame?: (handle: number) => void;
  watchVisibility?: (listener: () => void) => () => void;
}

interface FrameSlot {
  handle: number | undefined;
  unwatch: (() => void) | undefined;
  disposed: boolean;
}

const watchDocumentVisibility = (listener: () => void) =>
  on(document, "visibilitychange", listener);

export const createFrameScheduler = ({
  run,
  requestFrame = requestAnimationFrame,
  cancelFrame = cancelAnimationFrame,
  watchVisibility = watchDocumentVisibility,
}: FrameSchedulerOptions) => {
  const slot: FrameSlot = { handle: undefined, unwatch: undefined, disposed: false };

  const cancel = () => {
    slot.unwatch?.();
    slot.unwatch = undefined;

    if (slot.handle === undefined) return;

    cancelFrame(slot.handle);
    slot.handle = undefined;
  };

  const flush = () => {
    if (slot.disposed) return;

    cancel();
    run();
  };

  return {
    schedule: () => {
      if (slot.disposed || slot.handle !== undefined) return;

      slot.handle = requestFrame(() => {
        slot.handle = undefined;
        cancel();
        run();
      });
      slot.unwatch = watchVisibility(flush);
    },
    flush,
    dispose: () => {
      slot.disposed = true;
      cancel();
    },
  } satisfies FrameScheduler;
};
