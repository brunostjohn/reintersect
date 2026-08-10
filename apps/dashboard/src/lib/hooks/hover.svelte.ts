import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

class UseHoverStore {
  #hovering = $state(false);
  #enabled?: () => boolean;
  #attachment: Attachment;

  constructor(enabled?: () => boolean) {
    this.#enabled = enabled;

    this.#attachment = $derived.by(() => {
      if (enabled?.() === false) return () => {};

      return (node: Element) => {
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
