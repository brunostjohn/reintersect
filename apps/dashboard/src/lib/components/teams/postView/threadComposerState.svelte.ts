import type { RowKey } from "$lib/components/zero";
import { flushSync, getContext, setContext } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

const THREAD_COMPOSER_CTX_KEY = "threadComposerState";

export interface ThreadComposerStateOptions {
  floating?: boolean;
}

export interface ThreadComposerSlot {
  element: HTMLElement;
  rowKey: RowKey;
}

export interface ReplyToPostOptions {
  focus?: boolean;
}

export class ThreadComposerState {
  readonly #floating: boolean;
  #floatingTargetId = $state<string | null>(null);
  #floatingFocusSignal = $state(0);

  constructor({ floating = false }: ThreadComposerStateOptions = {}) {
    this.#floating = floating;
  }

  get floatingTargetId() {
    return this.#floatingTargetId;
  }

  get floatingFocusSignal() {
    return this.#floatingFocusSignal;
  }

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
    if (this.#floating) {
      flushSync(() => {
        this.#floatingTargetId = rootReplyId;
        this.#floatingFocusSignal += 1;
      });
      return;
    }

    flushSync(() => {
      this.#focusSignals.set(rootReplyId, (this.#focusSignals.get(rootReplyId) ?? 0) + 1);
    });
  }

  replyToPost({ focus = true }: ReplyToPostOptions = {}) {
    flushSync(() => {
      this.#floatingTargetId = null;
      if (focus) this.#floatingFocusSignal += 1;
    });
  }

  restoreTarget(rootReplyId: string | null) {
    this.#floatingTargetId = rootReplyId;
  }

  clearFloatingTarget() {
    this.#floatingTargetId = null;
  }

  close(rootReplyId: string) {
    if (this.#floatingTargetId === rootReplyId) this.#floatingTargetId = null;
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

export const provideThreadComposerState = (options: ThreadComposerStateOptions = {}) =>
  setContext(THREAD_COMPOSER_CTX_KEY, new ThreadComposerState(options));

export const useThreadComposerState = () =>
  getContext<ThreadComposerState>(THREAD_COMPOSER_CTX_KEY);
