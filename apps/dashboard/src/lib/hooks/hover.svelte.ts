import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";
import { useScrollHover } from "$lib/components/zero";

class UseHoverStore {
  #hovering = $state(false);
  #enabled?: () => boolean;
  #attachment: Attachment;
  #scrollHover = useScrollHover();

  constructor(enabled?: () => boolean) {
    this.#enabled = enabled;

    this.#attachment = $derived.by(() => {
      if (enabled?.() === false) return () => {};

      return (node: Element) => {
        const reconciled = this.#scrollHover?.containsPointer(node);
        if (reconciled !== undefined) this.#hovering = reconciled;

        const off = on(node, "mouseenter", () => (this.#hovering = true));
        const off2 = on(node, "mouseleave", () => (this.#hovering = false));

        return () => {
          off();
          off2();
        };
      };
    });
  }

  get current() {
    if (this.#enabled?.() === false) return false;

    return this.#hovering;
  }

  get attachment() {
    return this.#attachment;
  }
}

export const useHover = (enabled?: () => boolean) => new UseHoverStore(enabled);
