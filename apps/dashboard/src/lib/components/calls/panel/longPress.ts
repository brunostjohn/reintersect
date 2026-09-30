import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 10;

export const longPress =
  (onPress: () => void, onRelease?: () => void): Attachment<HTMLElement> =>
  (node) => {
    const press = { timer: 0, x: 0, y: 0, held: false };

    const cancel = () => {
      window.clearTimeout(press.timer);
      press.timer = 0;
    };

    const release = () => {
      cancel();

      if (!press.held) return;

      press.held = false;
      onRelease?.();
    };

    const offs = [
      on(node, "pointerdown", (event) => {
        if (event.pointerType !== "touch") return;

        release();
        press.x = event.clientX;
        press.y = event.clientY;
        press.timer = window.setTimeout(() => {
          press.timer = 0;
          press.held = true;
          onPress();
        }, LONG_PRESS_MS);
      }),
      on(node, "pointermove", (event) => {
        if (press.timer === 0) return;
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE_PX)
          cancel();
      }),
      on(node, "pointerup", release),
      on(node, "pointercancel", release),
    ];

    return () => {
      release();
      for (const off of offs) off();
    };
  };
