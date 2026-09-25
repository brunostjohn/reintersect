import { flushSync, getContext, setContext } from "svelte";

const THREAD_COMPOSER_CTX_KEY = "threadComposerState";

export interface ReplyToPostOptions {
  focus?: boolean;
}

export class ThreadComposerState {
  #floatingTargetId = $state<string | null>(null);
  #floatingFocusSignal = $state(0);

  get floatingTargetId() {
    return this.#floatingTargetId;
  }

  get floatingFocusSignal() {
    return this.#floatingFocusSignal;
  }

  open(rootReplyId: string) {
    flushSync(() => {
      this.#floatingTargetId = rootReplyId;
      this.#floatingFocusSignal += 1;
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
}

export const provideThreadComposerState = () =>
  setContext(THREAD_COMPOSER_CTX_KEY, new ThreadComposerState());

export const useThreadComposerState = () =>
  getContext<ThreadComposerState>(THREAD_COMPOSER_CTX_KEY);
