import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

class UseHoverStore {
  #hovering = $state(false);
  #attachment: Attachment;

  constructor() {
    this.#attachment = $derived((node: Element) => {
      const off = on(node, "mouseenter", () => (this.#hovering = true));
      const off2 = on(node, "mouseleave", () => (this.#hovering = false));

      return () => {
        off();
        off2();
      };
    });
  }

  get current() {
    return this.#hovering;
  }

  get attachment() {
    return this.#attachment;
  }
}

export const useHover = () => {
  return new UseHoverStore();
};
