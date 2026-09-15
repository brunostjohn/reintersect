import type { RowKey } from "$lib/components/zero";
import { flushSync, getContext, setContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

const THREAD_COMPOSER_CTX_KEY = "threadComposerState";

export interface ThreadComposerSlot {
  element: HTMLElement;
  rowKey: RowKey;
}

export class ThreadComposerState {
  #engagedIds = new SvelteSet<string>();

  get engagedInView() {
    return this.#engagedIds.size > 0;
  }

  setEngagedInView(id: string, engaged: boolean) {
    if (engaged) this.#engagedIds.add(id);
    else this.#engagedIds.delete(id);
  }

  #focusSignals = new SvelteMap<string, number>();
  #consumedSignals = new SvelteMap<string, number>();
  #slots = new SvelteMap<string, ThreadComposerSlot>();
  #overlayHeights = new SvelteMap<string, number>();

  get openIds(): string[] {
    return [...this.#focusSignals.keys()];
  }

  isOpen(rootReplyId: string) {
    return this.#focusSignals.has(rootReplyId);
  }

  focusSignal(rootReplyId: string) {
    return this.#focusSignals.get(rootReplyId);
  }

  consumedSignal(rootReplyId: string) {
    return this.#consumedSignals.get(rootReplyId);
  }

  markConsumed(rootReplyId: string, signal: number) {
    this.#consumedSignals.set(rootReplyId, signal);
  }

  open(rootReplyId: string) {
    flushSync(() => {
      this.#focusSignals.set(rootReplyId, (this.#focusSignals.get(rootReplyId) ?? 0) + 1);
    });
  }

  close(rootReplyId: string) {
    this.#focusSignals.delete(rootReplyId);
    this.#consumedSignals.delete(rootReplyId);
    this.#overlayHeights.delete(rootReplyId);
  }

  registerSlot(rootReplyId: string, slot: ThreadComposerSlot) {
    this.#slots.set(rootReplyId, slot);
    return () => {
      if (this.#slots.get(rootReplyId) === slot) this.#slots.delete(rootReplyId);
    };
  }

  slotOf(rootReplyId: string) {
    return this.#slots.get(rootReplyId);
  }

  setOverlayHeight(rootReplyId: string, height: number) {
    this.#overlayHeights.set(rootReplyId, height);
  }

  overlayHeightOf(rootReplyId: string) {
    return this.#overlayHeights.get(rootReplyId);
  }
}

export const provideThreadComposerState = () =>
  setContext(THREAD_COMPOSER_CTX_KEY, new ThreadComposerState());

export const useThreadComposerState = () =>
  getContext<ThreadComposerState>(THREAD_COMPOSER_CTX_KEY);
