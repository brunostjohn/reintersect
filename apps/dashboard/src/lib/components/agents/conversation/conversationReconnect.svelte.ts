import type { ConversationSession } from "./conversationSession.svelte";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import { dev } from "$lib/utils";

export const RECONNECT_SETTLE_DELAY_MS = 1500;
export const RECONNECT_BACKOFF_STEP_MS = 1000;
export const RECONNECT_MAX_ATTEMPTS = 5;

interface ConversationReconnectInputs {
  session: () => ConversationSession;
  ongoingStreamId: () => string | null;
  isStopping: () => boolean;
}

export class ConversationReconnect {
  readonly #isChatIdle;
  readonly #reconnectAttempts;
  readonly #hasExhaustedReconnects;

  constructor({ session, ongoingStreamId, isStopping }: ConversationReconnectInputs) {
    this.#isChatIdle = $derived(
      session().chat.status === "ready" || session().chat.status === "error",
    );
    this.#reconnectAttempts = $derived(
      session().reconnects.streamId === ongoingStreamId() ? session().reconnects.attempts : 0,
    );
    this.#hasExhaustedReconnects = $derived(
      (dev && agentDevtoolsSeam.store?.forceExhaustedReconnects === true) ||
        (ongoingStreamId() !== null &&
          this.#isChatIdle &&
          this.#reconnectAttempts >= RECONNECT_MAX_ATTEMPTS),
    );

    $effect(() => {
      if (session().isAttachedToStream) return;

      const streamId = ongoingStreamId();

      if (streamId === null || !this.#isChatIdle) return;
      if (this.#hasExhaustedReconnects || isStopping()) return;

      const active = session();
      const attempts = this.#reconnectAttempts;

      const timer = setTimeout(
        () => {
          active.reconnects = { streamId, attempts: attempts + 1 };
          active.attachToStream();
        },
        RECONNECT_SETTLE_DELAY_MS + attempts * RECONNECT_BACKOFF_STEP_MS,
      );

      return () => clearTimeout(timer);
    });
  }

  get reconnectAttempts() {
    return this.#reconnectAttempts;
  }

  get hasExhaustedReconnects() {
    return this.#hasExhaustedReconnects;
  }
}
