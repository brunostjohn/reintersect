import type { Attachment } from "svelte/attachments";
import type { RunesVirtualizer, VirtualKey } from "./virtualizer.svelte";
import { on } from "svelte/events";

const nodeKeys = new WeakMap<Element, VirtualKey>();

const HEIGHT_ANIMATIONS: ReadonlySet<string> = new Set([
  "accordion-down",
  "accordion-up",
  "collapsible-down",
  "collapsible-up",
]);

const HEIGHT_TRANSITIONS: ReadonlySet<string> = new Set([
  "height",
  "min-height",
  "max-height",
  "block-size",
  "min-block-size",
  "max-block-size",
  "grid-template-rows",
]);

export const measureRow =
  <TScrollElement extends Element, TItemElement extends Element>(
    virtualizer: RunesVirtualizer<TScrollElement, TItemElement>,
    getIndex: () => number,
  ): Attachment<TItemElement> =>
  (node) => {
    const index = getIndex();
    node.setAttribute("data-index", String(index));

    const key = virtualizer.keyOf(index);
    if (key !== null) {
      const previousKey = nodeKeys.get(node);
      if (previousKey !== undefined && previousKey !== key) {
        virtualizer.dropStaleKey(previousKey, node);
      }
      nodeKeys.set(node, key);
    }

    virtualizer.measureElement(node);

    const remeasure = () => virtualizer.remeasureElement(node);
    const offHeightMotion =
      node instanceof HTMLElement
        ? [
            on(node, "animationend", ({ animationName }) => {
              if (HEIGHT_ANIMATIONS.has(animationName)) remeasure();
            }),
            on(node, "transitionend", ({ propertyName }) => {
              if (HEIGHT_TRANSITIONS.has(propertyName)) remeasure();
            }),
          ]
        : [];
    return () => {
      for (const off of offHeightMotion) off();
      virtualizer.releaseElement(node, nodeKeys.get(node));
    };
  };
