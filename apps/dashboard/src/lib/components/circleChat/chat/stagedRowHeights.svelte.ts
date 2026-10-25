import type { Attachment } from "svelte/attachments";
import { SvelteMap } from "svelte/reactivity";

export class StagedRowHeights {
  readonly #measured = new SvelteMap<string, number>();
  readonly #last = new Map<string, number>();
  readonly #total = $derived([...this.#measured.values()].reduce((sum, height) => sum + height, 0));

  measure =
    (messageId: string): Attachment<HTMLElement> =>
    (node) => {
      const observer = new ResizeObserver(([entry]) => {
        const height = entry?.borderBoxSize[0]?.blockSize ?? 0;

        this.#measured.set(messageId, height);
        this.#last.set(messageId, height);
      });

      observer.observe(node);

      return () => {
        observer.disconnect();
        this.#measured.delete(messageId);
      };
    };

  get total() {
    return this.#total;
  }

  handoff = (messageId: string) => this.#last.get(messageId);
}
