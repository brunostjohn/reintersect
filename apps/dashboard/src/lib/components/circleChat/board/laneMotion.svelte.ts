import type { Attachment } from "svelte/attachments";
import type { RowOffset } from "$lib/dnd/rowMotion";
import { untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { flipDeltas, ROW_MOTION_MS } from "$lib/dnd/rowMotion";

const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";

const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";

interface LaneFrame {
  previous: ReadonlyMap<string, RowOffset>;
  known: ReadonlySet<string> | null;
  entering: Set<string>;
  expiry: number;
}

export const createLaneMotion = (order: () => ReadonlyArray<string>) => {
  const elements = new Map<string, HTMLElement>();
  const running = new Map<string, Animation>();
  const attachments = new Map<string, Attachment<HTMLElement>>();
  const frame: LaneFrame = { previous: new Map(), known: null, entering: new Set(), expiry: 0 };

  const measure = () =>
    new Map(
      Array.from(elements, ([id, element]) => {
        const { left, top } = element.getBoundingClientRect();

        return [id, { x: left, y: top }];
      }),
    );

  const play = (id: string, element: HTMLElement, keyframes: Keyframe[], easing: string) => {
    running.get(id)?.cancel();
    running.set(
      id,
      element.animate(keyframes, {
        duration: prefersReducedMotion.current ? 0 : ROW_MOTION_MS,
        easing,
      }),
    );
  };

  $effect.pre(() => {
    const ids = order();

    untrack(() => {
      const { known } = frame;
      const next = new Set(ids);

      frame.previous = measure();
      frame.entering = new Set(known === null ? [] : ids.filter((id) => !known.has(id)));
      frame.known = next;
      for (const id of attachments.keys()) {
        if (!next.has(id)) attachments.delete(id);
      }
      frame.expiry = requestAnimationFrame(() => frame.entering.clear());
    });

    return () => cancelAnimationFrame(frame.expiry);
  });

  $effect(() => {
    order();
    untrack(() => {
      for (const { id, dx, dy } of flipDeltas(frame.previous, measure())) {
        const element = elements.get(id);

        if (element === undefined) continue;

        play(
          id,
          element,
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
          EASE_IN_OUT,
        );
      }
    });
  });

  const track = (id: string) => {
    const cached = attachments.get(id);

    if (cached !== undefined) return cached;

    const attachment: Attachment<HTMLElement> = (element) => {
      elements.set(id, element);
      if (frame.entering.delete(id)) {
        play(
          id,
          element,
          [
            { opacity: 0, transform: "translateY(-4px)" },
            { opacity: 1, transform: "none" },
          ],
          EASE_OUT,
        );
      }

      return () => {
        running.get(id)?.cancel();
        running.delete(id);
        if (elements.get(id) === element) elements.delete(id);
      };
    };

    attachments.set(id, attachment);

    return attachment;
  };

  return { track };
};
