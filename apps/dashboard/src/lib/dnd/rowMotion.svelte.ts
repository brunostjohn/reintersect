import type { Attachment } from "svelte/attachments";
import type { RowOffset } from "./rowMotion";
import { tick, untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { flipDeltas, ROW_MOTION_MS } from "./rowMotion";

const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";

type RowEnter = "fade" | "reveal";

interface RowMotionOptions {
  readonly axis?: "x" | "y";
  readonly enter?: RowEnter;
  readonly ready?: () => boolean;
}

export const createRowMotion = (
  orderedIds: () => ReadonlyArray<string>,
  { axis = "y", enter = "fade", ready = () => true }: RowMotionOptions = {},
) => {
  const elements = new Map<string, HTMLElement>();
  const running = new Map<string, Animation>();
  const frame = { previous: new Map<string, RowOffset>(), armed: false };
  const size = axis === "x" ? "width" : "height";
  const margin = axis === "x" ? "marginLeft" : "marginTop";
  const gap = axis === "x" ? "columnGap" : "rowGap";
  const translate = axis === "x" ? "translateX" : "translateY";
  const duration = () => (prefersReducedMotion.current ? 0 : ROW_MOTION_MS);
  const offsetOf = (element: HTMLElement) => {
    const outer = element.getBoundingClientRect();
    const inner = element.firstElementChild?.getBoundingClientRect() ?? outer;

    return { x: inner.left, y: outer.top };
  };
  const measure = () => new Map(Array.from(elements, ([id, element]) => [id, offsetOf(element)]));

  const start = (id: string, animation: Animation) => {
    running.get(id)?.cancel();
    running.set(id, animation);

    return animation;
  };

  const gapOf = (element: HTMLElement) => {
    const parent = element.parentElement;

    return parent === null ? 0 : Number.parseFloat(getComputedStyle(parent)[gap]) || 0;
  };

  const currentFrame = (element: HTMLElement): Keyframe => {
    const style = getComputedStyle(element);

    return {
      [size]: `${element.getBoundingClientRect()[size]}px`,
      [margin]: style[margin],
      opacity: style.opacity,
    };
  };

  const collapsedFrame = (element: HTMLElement): Keyframe => ({
    [size]: "0px",
    [margin]: `${-gapOf(element)}px`,
    opacity: 0,
  });

  const fullFrame = (element: HTMLElement): Keyframe => ({
    [size]: `${element.getBoundingClientRect()[size]}px`,
    [margin]: "0px",
    opacity: 1,
  });

  const reveal = (id: string, element: HTMLElement, from: Keyframe) => {
    running.get(id)?.cancel();
    element.style.overflow = "hidden";

    const animation = start(
      id,
      element.animate([from, fullFrame(element)], { duration: duration(), easing: EASE_OUT }),
    );

    animation.finished
      .then(() => {
        element.style.overflow = "";
      })
      .catch(() => undefined);
  };

  const fade = (id: string, element: HTMLElement) => {
    start(
      id,
      element.animate(
        [
          { opacity: 0, transform: `${translate}(-4px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration: duration(), easing: EASE_OUT },
      ),
    );
  };

  const order = $derived(orderedIds().join("\n"));

  $effect.pre(() => {
    void order;
    frame.previous = untrack(measure);
  });

  $effect(() => {
    void order;
    if (!ready()) {
      frame.armed = false;
      return;
    }
    if (frame.armed)
      untrack(() => {
        for (const { id, dx, dy } of flipDeltas(frame.previous, measure())) {
          const element = elements.get(id);

          if (element === undefined) continue;

          start(
            id,
            element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
              duration: duration(),
              easing: EASE_IN_OUT,
            }),
          );
        }
      });
    if (!frame.armed) {
      void tick().then(() => {
        frame.armed = untrack(ready);
      });
    }
  });

  const track =
    (id: () => string): Attachment<HTMLElement> =>
    (element) => {
      const key = untrack(id);

      elements.set(key, element);
      if (frame.armed && untrack(ready)) {
        if (enter === "reveal") reveal(key, element, collapsedFrame(element));
        else fade(key, element);
      }

      return () => {
        running.get(key)?.cancel();
        elements.delete(key);
        running.delete(key);
      };
    };

  const expand = (ids: ReadonlyArray<string>) => {
    for (const id of ids) {
      const element = elements.get(id);

      if (element !== undefined) reveal(id, element, currentFrame(element));
    }
  };

  const collapse = (ids: ReadonlyArray<string>) =>
    Promise.all(
      ids.flatMap((id) => {
        const element = elements.get(id);

        if (element === undefined) return [];

        const from = currentFrame(element);

        running.get(id)?.cancel();
        element.style.overflow = "hidden";

        const animation = start(
          id,
          element.animate([from, collapsedFrame(element)], {
            duration: duration(),
            easing: EASE_OUT,
            fill: "forwards",
          }),
        );

        return [animation.finished.then(() => true).catch(() => false)];
      }),
    ).then((settled) => settled.every(Boolean));

  return { track, expand, collapse };
};
