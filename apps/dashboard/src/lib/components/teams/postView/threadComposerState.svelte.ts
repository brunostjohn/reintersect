import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const THREAD_COMPOSER_CTX_KEY = "threadComposerState";

class ThreadComposerState {
  #focusSignals = new SvelteMap<string, number>();

  isOpen(rootReplyId: string) {
    return this.#focusSignals.has(rootReplyId);
  }

  focusSignal(rootReplyId: string) {
    return this.#focusSignals.get(rootReplyId);
  }

  open(rootReplyId: string) {
    this.#focusSignals.set(rootReplyId, (this.#focusSignals.get(rootReplyId) ?? 0) + 1);
  }
}

export const provideThreadComposerState = () =>
  setContext(THREAD_COMPOSER_CTX_KEY, new ThreadComposerState());

export const useThreadComposerState = () =>
  getContext<ThreadComposerState>(THREAD_COMPOSER_CTX_KEY);
