export const PENDING_POLL_MS = 100;

export type ChatFrameRequest = (run: () => void) => () => void;

const requestFrame: ChatFrameRequest = (run) => {
  const handle = requestAnimationFrame(run);
  return () => cancelAnimationFrame(handle);
};

interface ChatFlushLoopOptions {
  flush: () => void;
  frame?: ChatFrameRequest;
}

export class ChatFlushLoop {
  readonly #flush: () => void;
  readonly #frame: ChatFrameRequest;
  #cancelFrame: (() => void) | null = null;
  #poll: ReturnType<typeof setTimeout> | null = null;

  constructor({ flush, frame = requestFrame }: ChatFlushLoopOptions) {
    this.#flush = flush;
    this.#frame = frame;
  }

  schedule() {
    if (this.#cancelFrame !== null) return;

    this.#cancelFrame = this.#frame(() => {
      this.#cancelFrame = null;
      this.#flush();
    });
  }

  poll(pending: boolean) {
    if (!pending) {
      this.#clearPoll();
      return;
    }
    if (this.#poll !== null) return;

    this.#poll = setTimeout(() => {
      this.#poll = null;
      this.#flush();
    }, PENDING_POLL_MS);
  }

  cancel() {
    this.#cancelFrame?.();
    this.#cancelFrame = null;
    this.#clearPoll();
  }

  #clearPoll() {
    if (this.#poll !== null) clearTimeout(this.#poll);
    this.#poll = null;
  }
}
