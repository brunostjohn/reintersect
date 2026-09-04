import type { Attachment } from "svelte/attachments";

class ClampOverflowState {
  #overflowing = $state(false);

  get overflowing() {
    return this.#overflowing;
  }

  watch = (key: string): Attachment<HTMLElement> => {
    void key;

    return (node) => {
      const measure = () => {
        const clamped = node.firstElementChild ?? node;

        this.#overflowing = clamped.scrollHeight > clamped.clientHeight + 1;
      };

      measure();

      if (typeof ResizeObserver === "undefined") return;

      const observer = new ResizeObserver(measure);
      observer.observe(node);

      return () => observer.disconnect();
    };
  };
}

export const createClampOverflow = () => new ClampOverflowState();
