import type { Attachment } from "svelte/attachments";
import type { RunesVirtualizer, VirtualKey } from "./virtualizer.svelte";

const nodeKeys = new WeakMap<Element, VirtualKey>();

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

    return () => {
      virtualizer.releaseElement(node, nodeKeys.get(node));
    };
  };
