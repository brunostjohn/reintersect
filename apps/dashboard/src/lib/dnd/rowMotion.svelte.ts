import type { Attachment } from "svelte/attachments";
import { tick, untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { flipDeltas, ROW_MOTION_MS } from "./rowMotion";

const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";

export const createRowMotion = (
  orderedIds: () => ReadonlyArray<string>,
  { axis = "y" }: { readonly axis?: "x" | "y" } = {},
) => {
  const elements = new Map<string, HTMLElement>();
  const running = new Map<string, Animation>();
  const frame = { previous: new Map<string, number>(), armed: false };
  const side = axis === "x" ? "left" : "top";
  const translate = axis === "x" ? "translateX" : "translateY";
  const duration = () => (prefersReducedMotion.current ? 0 : ROW_MOTION_MS);
  const measure = () =>
    new Map(Array.from(elements, ([id, element]) => [id, element.getBoundingClientRect()[side]]));

  $effect.pre(() => {
    orderedIds();
    frame.previous = untrack(measure);
  });

  $effect(() => {
    orderedIds();
    untrack(() => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
      for (const { id, delta } of flipDeltas(frame.previous, measure())) {
        const animation = elements
          .get(id)
          ?.animate([{ transform: `${translate}(${delta}px)` }, { transform: "none" }], {
            duration: duration(),
            easing: EASE_IN_OUT,
          });

        if (animation !== undefined) running.set(id, animation);
      }
    });
    if (!frame.armed) {
      void tick().then(() => {
        frame.armed = true;
      });
    }
  });

  const track =
    (id: () => string): Attachment<HTMLElement> =>
    (element) => {
      const key = untrack(id);

      elements.set(key, element);
      if (frame.armed) {
        running.set(
          key,
          element.animate(
            [
              { opacity: 0, transform: `${translate}(-4px)` },
              { opacity: 1, transform: "none" },
            ],
            { duration: duration(), easing: EASE_OUT },
          ),
        );
      }

      return () => {
        elements.delete(key);
        running.delete(key);
      };
    };

  return { track };
};
