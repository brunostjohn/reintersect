import type { DraggableOptions } from "@thisux/sveltednd";
import { draggable } from "@thisux/sveltednd";
import { reorderSource } from "./dropRule";

export interface QueueDragData {
  readonly id: string;
  readonly title: string;
}

export const queueDraggable = (node: HTMLElement, options: DraggableOptions<QueueDragData>) => {
  const instance = draggable(node, options);
  const unmark = reorderSource(node);

  const relax = (current: DraggableOptions<QueueDragData>) => {
    node.style.touchAction = current.disabled ? "" : "pan-y";
    node.tabIndex = -1;
  };

  relax(options);

  return {
    update(next: DraggableOptions<QueueDragData>) {
      instance.update?.(next);
      relax(next);
    },
    destroy() {
      unmark();
      instance.destroy?.();
    },
  };
};
