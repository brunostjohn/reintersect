import type { FrameLoop } from "./types";
import { Order } from "effect";

const FIRST_FRAME_MS = 16.7;

const frameDelta = Order.clamp(Order.number)({ minimum: 1, maximum: 50 });

interface VisibilitySource {
  readonly hidden: () => boolean;
  readonly watch: (listener: () => void) => () => void;
}

interface FrameLoopOptions {
  readonly frame: (nowMs: number, dtMs: number) => void;
  readonly isAnimating: () => boolean;
  readonly requestFrame?: (callback: (nowMs: number) => void) => number;
  readonly cancelFrame?: (handle: number) => void;
  readonly visibility?: VisibilitySource;
}

interface LoopSlot {
  handle: number | undefined;
  lastMs: number | null;
  destroyed: boolean;
}

const DOCUMENT_VISIBILITY: VisibilitySource = {
  hidden: () => document.hidden,
  watch: (listener) => {
    document.addEventListener("visibilitychange", listener);

    return () => document.removeEventListener("visibilitychange", listener);
  },
};

export const createFrameLoop = ({
  frame,
  isAnimating,
  requestFrame = requestAnimationFrame,
  cancelFrame = cancelAnimationFrame,
  visibility = DOCUMENT_VISIBILITY,
}: FrameLoopOptions): FrameLoop => {
  const slot: LoopSlot = { handle: undefined, lastMs: null, destroyed: false };

  const cancel = () => {
    slot.lastMs = null;

    if (slot.handle === undefined) return;

    cancelFrame(slot.handle);
    slot.handle = undefined;
  };

  const tick = (nowMs: number) => {
    slot.handle = undefined;

    if (slot.destroyed || visibility.hidden()) {
      slot.lastMs = null;
      return;
    }

    const dtMs = slot.lastMs === null ? FIRST_FRAME_MS : frameDelta(nowMs - slot.lastMs);

    slot.lastMs = nowMs;
    frame(nowMs, dtMs);

    if (isAnimating()) schedule();
    if (slot.handle === undefined) slot.lastMs = null;
  };

  const schedule = () => {
    if (slot.destroyed || slot.handle !== undefined || visibility.hidden()) return;

    slot.handle = requestFrame(tick);
  };

  const unwatch = visibility.watch(() => {
    if (visibility.hidden()) {
      cancel();
      return;
    }

    schedule();
  });

  return {
    request: schedule,
    destroy: () => {
      slot.destroyed = true;
      cancel();
      unwatch();
    },
  };
};
