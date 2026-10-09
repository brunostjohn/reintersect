import type { MarkdownBlockChange, MarkdownBlockPatch } from "@reintersect/agent-markdown-svelte";
import type { StreamdownToken } from "svelte-streamdown/parser";
import { MARKDOWN_BLOCK_BATCH_SIZE } from "@reintersect/agent-markdown-svelte/parser";

export class MarkdownPublication {
  readonly #visible = new Map<number, StreamdownToken[]>();
  readonly #pending = new Map<number, StreamdownToken[]>();
  #length: number;
  #publishedLength: number;
  #resize = false;

  constructor(publishedLength: number) {
    this.#length = publishedLength;
    this.#publishedLength = publishedLength;
  }

  enqueue(patch: MarkdownBlockPatch) {
    if (patch.length < this.#length) {
      for (const queue of [this.#visible, this.#pending]) {
        for (const index of queue.keys()) {
          if (index >= patch.length) queue.delete(index);
        }
      }
    }

    this.#resize ||= patch.length !== this.#length;
    this.#length = patch.length;
    this.#publishedLength = Math.min(this.#publishedLength, patch.length);

    for (const change of patch.changes) {
      const queue = change.index < this.#publishedLength ? this.#visible : this.#pending;

      queue.set(change.index, change.tokens);
    }
  }

  take() {
    if (!this.hasPending) return undefined;

    const changes: MarkdownBlockChange[] = [];

    for (const queue of [this.#visible, this.#pending]) {
      for (const [index, tokens] of queue) {
        if (changes.length === MARKDOWN_BLOCK_BATCH_SIZE) break;

        changes.push({ index, tokens });
        queue.delete(index);
        this.#publishedLength = Math.max(this.#publishedLength, index + 1);
      }
    }

    this.#resize = false;

    return { length: this.#length, changes };
  }

  get hasPending() {
    return this.#resize || this.#visible.size > 0 || this.#pending.size > 0;
  }

  clear() {
    this.#visible.clear();
    this.#pending.clear();
    this.#resize = false;
  }
}
