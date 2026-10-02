import type { ConversationSession } from "./conversationSession.svelte";
import type { RootEvent } from "./types";
import { agentDevtoolsSeam } from "$lib/components/agents/devtools";
import { useAgentNoun } from "$lib/preferences";
import { dev } from "$lib/utils";
import {
  hasLandedReply,
  resolveLostConnectionError,
  resolveTransportError,
  resolveVisibleChatError,
} from "./transportError";

interface ConversationTransportStateInputs {
  session: () => ConversationSession;
  rootEvents: () => readonly RootEvent[];
  ongoingStreamId: () => string | null;
  hasExhaustedReconnects: () => boolean;
}

export class ConversationTransportState {
  readonly #agentNoun = useAgentNoun();
  readonly #trailingReplyLanded;
  readonly #errorFollowsLandedReply;
  readonly #transportRetryable;
  readonly #transportError;

  constructor({
    session,
    rootEvents,
    ongoingStreamId,
    hasExhaustedReconnects,
  }: ConversationTransportStateInputs) {
    this.#trailingReplyLanded = $derived(
      hasLandedReply({ trailing: session().live.trailing, rootEvents: rootEvents() }),
    );
    this.#errorFollowsLandedReply = $derived(
      session().lastRequest === "resume" && this.#trailingReplyLanded,
    );
    this.#transportRetryable = $derived(
      ongoingStreamId() !== null ||
        session().live.trailing?.role !== "assistant" ||
        !this.#trailingReplyLanded,
    );

    $effect(() => {
      const { chat } = session();

      if (chat.error === undefined) return;
      if (ongoingStreamId() !== null || !this.#errorFollowsLandedReply) return;

      chat.clearError();
    });

    this.#transportError = $derived(
      resolveTransportError({
        devSimulatedError: dev ? (agentDevtoolsSeam.store?.simulatedError ?? null) : null,
        sendRejection: session().sendRejection,
        lostConnectionError: resolveLostConnectionError({
          hasExhaustedReconnects: hasExhaustedReconnects(),
          agentNoun: this.#agentNoun.lower,
        }),
        chatError: resolveVisibleChatError({
          chatError: session().chat.error,
          ongoingStreamId: ongoingStreamId(),
          hasExhaustedReconnects: hasExhaustedReconnects(),
          errorFollowsLandedReply: this.#errorFollowsLandedReply,
        }),
        agentNoun: this.#agentNoun.lower,
      }),
    );
  }

  get trailingReplyLanded() {
    return this.#trailingReplyLanded;
  }

  get transportRetryable() {
    return this.#transportRetryable;
  }

  get transportError() {
    return this.#transportError;
  }
}
