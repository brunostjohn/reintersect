import type { Attachment } from "svelte/attachments";
import { Duration } from "effect";
import { on } from "svelte/events";

export const LONG_PRESS_MS = Duration.toMillis(Duration.millis(500));

export const LONG_PRESS_SLOP_PX = 10;

interface PressState {
  timer: ReturnType<typeof setTimeout> | undefined;
  x: number;
  y: number;
  fired: boolean;
}

export const longPress =
  (onPress: () => void): Attachment<HTMLElement> =>
  (element) => {
    const state: PressState = { timer: undefined, x: 0, y: 0, fired: false };

    const cancel = () => {
      clearTimeout(state.timer);
      state.timer = undefined;
    };

    const start = (event: PointerEvent) => {
      cancel();
      state.fired = false;

      if (event.pointerType === "mouse") return;

      state.x = event.clientX;
      state.y = event.clientY;
      state.timer = setTimeout(() => {
        state.timer = undefined;
        state.fired = true;
        onPress();
      }, LONG_PRESS_MS);
    };

    const move = (event: PointerEvent) => {
      if (state.timer === undefined) return;
      if (Math.hypot(event.clientX - state.x, event.clientY - state.y) > LONG_PRESS_SLOP_PX) {
        cancel();
      }
    };

    const swallow = (event: Event) => {
      if (!state.fired) return;

      event.preventDefault();
      event.stopPropagation();
    };

    const stops = [
      on(element, "pointerdown", start),
      on(element, "pointermove", move),
      on(element, "pointerup", cancel),
      on(element, "pointercancel", cancel),
      on(element, "pointerleave", cancel),
      on(element, "contextmenu", swallow),
      on(element, "click", swallow, { capture: true }),
    ];

    return () => {
      cancel();
      for (const stop of stops) stop();
    };
  };
