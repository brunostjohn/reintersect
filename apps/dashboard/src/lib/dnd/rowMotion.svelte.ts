import type { Attachment } from "svelte/attachments";
import { tick, untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { flipDeltas, ROW_MOTION_MS } from "./rowMotion";

const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";

export const createRowMotion = (orderedIds: () => ReadonlyArray<string>) => {
  const elements = new Map<string, HTMLElement>();
  const frame = { previous: new Map<string, number>(), armed: false };
  const duration = () => (prefersReducedMotion.current ? 0 : ROW_MOTION_MS);
  const measure = () =>
    new Map(Array.from(elements, ([id, element]) => [id, element.getBoundingClientRect().top]));

  $effect.pre(() => {
    orderedIds();
    frame.previous = untrack(measure);
  });

  $effect(() => {
    orderedIds();
    untrack(() => {
      for (const element of elements.values()) {
        for (const animation of element.getAnimations()) animation.cancel();
      }
      for (const { id, dy } of flipDeltas(frame.previous, measure())) {
        elements.get(id)?.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
          duration: duration(),
          easing: EASE_IN_OUT,
        });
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
        element.animate(
          [
            { opacity: 0, transform: "translateY(-4px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: duration(), easing: EASE_OUT },
        );
      }

      return () => {
        elements.delete(key);
      };
    };

  return { track };
};
