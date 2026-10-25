import type { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

const PUBLISH_HANDOFF_MS = 2000;

const revoke = (uploads: ReadonlyArray<ChatUpload>) => {
  for (const upload of uploads) upload.revoke();
};

export class StagedHandoffs {
  readonly #active = new SvelteSet<string>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  readonly #retiring = new SvelteMap<string, ReadonlyArray<ChatUpload>>();

  begin = (messageId: string) => {
    this.#active.add(messageId);
  };

  applied = (messageId: string) => {
    clearTimeout(this.#timers.get(messageId));
    this.#timers.set(
      messageId,
      setTimeout(() => this.end(messageId), PUBLISH_HANDOFF_MS),
    );
  };

  retire = (messageId: string, uploads: ReadonlyArray<ChatUpload>) => {
    if (this.#active.has(messageId)) this.#retiring.set(messageId, uploads);
    else revoke(uploads);
  };

  end = (messageId: string) => {
    const uploads = this.#retiring.get(messageId);

    this.cancel(messageId);
    if (uploads !== undefined) revoke(uploads);
  };

  cancel = (messageId: string) => {
    clearTimeout(this.#timers.get(messageId));
    this.#timers.delete(messageId);
    this.#active.delete(messageId);
    this.#retiring.delete(messageId);
  };

  has = (messageId: string) => this.#active.has(messageId);

  uploads = (messageId: string) => this.#retiring.get(messageId);

  clear = () => {
    for (const messageId of [...this.#active]) this.end(messageId);
  };
}
