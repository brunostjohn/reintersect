import type { ConversationSession } from "./conversationSession.svelte";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import { StreamReconnectScheduler } from "$lib/components/agents/stream";
import { dev } from "$lib/utils";

interface ConversationReconnectInputs {
  session: () => ConversationSession;
  ongoingStreamId: () => string | null;
  isStopping: () => boolean;
}

export class ConversationReconnect {
  readonly #reconnectAttempts;
  readonly #scheduler;
  readonly #hasExhaustedReconnects;

  constructor({ session, ongoingStreamId, isStopping }: ConversationReconnectInputs) {
    this.#reconnectAttempts = $derived(
      session().reconnects.streamId === ongoingStreamId() ? session().reconnects.attempts : 0,
    );
    this.#scheduler = new StreamReconnectScheduler({
      streamId: ongoingStreamId,
      attempts: () => this.#reconnectAttempts,
      isChatIdle: () => session().chat.status === "ready" || session().chat.status === "error",
      isAttached: () => session().isAttachedToStream,
      isSuspended: isStopping,
      recordAttempt: (record) => {
        session().reconnects = record;
      },
      attach: () => session().attachToStream(),
    });
    this.#hasExhaustedReconnects = $derived(
      (dev && agentDevtoolsSeam.store?.forceExhaustedReconnects === true) ||
        this.#scheduler.hasExhaustedAttempts,
    );
  }

  get reconnectAttempts() {
    return this.#reconnectAttempts;
  }

  get hasExhaustedReconnects() {
    return this.#hasExhaustedReconnects;
  }
}
