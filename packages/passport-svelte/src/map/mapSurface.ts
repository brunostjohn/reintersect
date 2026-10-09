import type { Attachment } from "svelte/attachments";
import type { Point } from "#geometry/types.ts";
import type { GesturePhase, PointerInput, SurfaceHandlers } from "./types";
import { on } from "svelte/events";
import { isGestureEvent } from "./gestures";

interface HoverState {
  frame: number;
  point: Point;
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement);

export const mapSurface =
  (handlers: SurfaceHandlers): Attachment<HTMLElement> =>
  (node) => {
    const hover: HoverState = { frame: 0, point: { x: 0, y: 0 } };

    const local = (event: { clientX: number; clientY: number }) => {
      const rect = node.getBoundingClientRect();

      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const input = (event: PointerEvent) =>
      ({
        id: event.pointerId,
        pointerType: event.pointerType,
        button: event.button,
        ...local(event),
      }) satisfies PointerInput;

    const scheduleHover = (event: PointerEvent) => {
      hover.point = local(event);

      if (hover.frame !== 0) return;

      hover.frame = requestAnimationFrame(() => {
        hover.frame = 0;
        node.style.cursor = handlers.hoverTarget(hover.point) ? "pointer" : "grab";
      });
    };

    const release = (cancelled: boolean) => (event: PointerEvent) => {
      handlers.pointerUp(input(event), cancelled);
      node.style.cursor = "grab";
    };

    const gesture = (phase: GesturePhase) => (event: Event) => {
      if (!isGestureEvent(event)) return;

      event.preventDefault();
      handlers.gesture(phase, event.scale, local(event));
    };

    const offs = [
      on(
        node,
        "wheel",
        (event) => {
          event.preventDefault();
          handlers.wheel(event, local(event));
        },
        { passive: false },
      ),
      on(node, "pointerdown", (event) => {
        if (event.button > 0) return;

        node.setPointerCapture(event.pointerId);
        handlers.pointerDown(input(event));
      }),
      on(node, "pointermove", (event) => {
        const mouse = event.pointerType === "mouse";

        if (handlers.pointerMove(input(event))) {
          if (mouse) node.style.cursor = "grabbing";
          return;
        }

        if (mouse) scheduleHover(event);
      }),
      on(node, "pointerup", release(false)),
      on(node, "pointercancel", release(true)),
      on(node, "dblclick", (event) => handlers.doubleClick(local(event))),
      on(node, "keydown", (event) => {
        if (!isEditable(event.target)) handlers.key(event);
      }),
      on(node, "gesturestart", gesture("start")),
      on(node, "gesturechange", gesture("change")),
      on(node, "gestureend", gesture("end")),
    ];

    node.style.touchAction = "none";
    node.style.cursor = "grab";

    return () => {
      cancelAnimationFrame(hover.frame);

      for (const off of offs) off();

      node.style.removeProperty("touch-action");
      node.style.removeProperty("cursor");
    };
  };
