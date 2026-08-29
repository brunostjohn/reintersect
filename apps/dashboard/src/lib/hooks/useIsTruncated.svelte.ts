import type { Attachment } from "svelte/attachments";

class TruncationState {
  #truncated = $state(false);

  get truncated() {
    return this.#truncated;
  }

  /**
   * Re-attaches whenever `text` changes, because a `truncate` box keeps its
   * clientWidth when the words inside it change and no resize is observed.
   */
  watch = (text: string): Attachment<HTMLElement> => {
    void text;

    return (node) => {
      const measure = () => {
        this.#truncated = node.scrollWidth > node.clientWidth + 1;
      };

      measure();

      if (typeof ResizeObserver === "undefined") return;

      const observer = new ResizeObserver(measure);
      observer.observe(node);

      return () => observer.disconnect();
    };
  };
}

export const useIsTruncated = () => new TruncationState();
