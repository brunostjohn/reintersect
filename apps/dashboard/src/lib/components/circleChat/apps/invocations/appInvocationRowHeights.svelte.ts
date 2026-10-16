import type { Attachment } from "svelte/attachments";
import { Array } from "effect";
import { SvelteMap } from "svelte/reactivity";

export const APP_INVOCATION_ROW_PX = 71;

export class AppInvocationRowHeights {
  readonly #measured = new SvelteMap<string, number>();

  measure =
    (id: string): Attachment<HTMLElement> =>
    (node) => {
      const observer = new ResizeObserver(([entry]) => {
        if (entry !== undefined) this.#measured.set(id, entry.borderBoxSize[0]?.blockSize ?? 0);
      });

      observer.observe(node);

      return () => {
        observer.disconnect();
        this.#measured.delete(id);
      };
    };

  total = (rows: ReadonlyArray<{ readonly id: string }>) =>
    Array.reduce(rows, 0, (sum, { id }) => sum + (this.#measured.get(id) ?? APP_INVOCATION_ROW_PX));
}
