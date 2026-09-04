import { on } from "svelte/events";
import { RECONNECT_MAX_ATTEMPTS, reconnectDelayMs } from "./reconnectBackoff";

export interface ReconnectAttemptRecord {
  streamId: string;
  attempts: number;
}

export interface StreamReconnectSchedulerInputs {
  streamId: () => string | null;
  attempts: () => number;
  isChatIdle: () => boolean;
  isAttached: () => boolean;
  isSuspended: () => boolean;
  recordAttempt: (record: ReconnectAttemptRecord) => void;
  attach: () => void;
  random?: () => number;
}

export class StreamReconnectScheduler {
  #attachedStreamId = $state<string | null>(null);
  readonly #hasExhaustedAttempts;

  constructor(inputs: StreamReconnectSchedulerInputs) {
    const { streamId, attempts, isChatIdle, isAttached, isSuspended, recordAttempt, attach } =
      inputs;
    const random = inputs.random ?? Math.random;

    this.#hasExhaustedAttempts = $derived(
      streamId() !== null && isChatIdle() && attempts() >= RECONNECT_MAX_ATTEMPTS,
    );

    $effect(() => {
      const currentStreamId = streamId();

      if (currentStreamId === null) {
        this.#attachedStreamId = null;
        return;
      }

      if (isAttached()) this.#attachedStreamId = currentStreamId;
    });

    $effect(() => {
      if (isAttached()) return;

      const currentStreamId = streamId();

      if (currentStreamId === null || !isChatIdle()) return;
      if (this.#hasExhaustedAttempts || isSuspended()) return;

      const currentAttempts = attempts();
      const delay = reconnectDelayMs({
        attempts: currentAttempts,
        hasAttachedToStream: this.#attachedStreamId === currentStreamId,
        random,
      });

      const timer = setTimeout(() => {
        recordAttempt({ streamId: currentStreamId, attempts: currentAttempts + 1 });
        attach();
      }, delay);

      return () => clearTimeout(timer);
    });

    $effect(() => {
      const wake = () => {
        if (document.visibilityState !== "visible") return;

        const currentStreamId = streamId();

        if (currentStreamId === null || isAttached()) return;
        if (!isChatIdle() || isSuspended()) return;

        recordAttempt({ streamId: currentStreamId, attempts: 1 });
        attach();
      };

      const offVisibilityChange = on(document, "visibilitychange", wake);
      const offOnline = on(window, "online", wake);

      return () => {
        offVisibilityChange();
        offOnline();
      };
    });
  }

  get hasExhaustedAttempts() {
    return this.#hasExhaustedAttempts;
  }
}
