import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { AgentCapabilities } from "@reintersect/effect/schema";
import type { ConversationListCore } from "$lib/components/agents/conversation";
import { getInitialAgentConversationMessagesQuery } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { onDestroy } from "svelte";
import { ConversationTurns } from "$lib/components/agents/turns";

interface SubagentConversationCoreInputs {
  readonly conversationId: () => string | undefined;
  readonly conversationType: () => ConversationType;
  readonly running: () => boolean;
}

const NO_PENDING_MESSAGES: readonly AgentUIMessage[] = [];

const READ_ONLY_CAPABILITIES: AgentCapabilities = {
  edit: false,
  regenerate: false,
  compact: false,
  steer: false,
  copy: false,
  subagents: false,
  activity: false,
};

export class SubagentConversationCore implements ConversationListCore {
  readonly #inputs: SubagentConversationCoreInputs;
  readonly #roots;
  readonly #rootEvents;
  readonly turns: ConversationTurns;
  readonly reactionsEnabled = false;
  readonly canWrite = false;
  readonly capabilities = READ_ONLY_CAPABILITIES;
  readonly hasMultipleParticipants = false;
  readonly latestTurnCompacted = false;
  readonly selfAuthor = undefined;
  readonly feedbackApi = undefined;
  readonly turnRewrite: ConversationListCore["turnRewrite"] = {
    canRewrite: false,
    retryReply: () => Promise.resolve(),
    resendEditedMessage: () => Promise.resolve(false),
    regenerate: () => Promise.resolve(),
  };
  readonly composerSend: ConversationListCore["composerSend"] = {
    retry: () => undefined,
    pendingMessage: () => undefined,
  };

  constructor(inputs: SubagentConversationCoreInputs) {
    this.#inputs = inputs;
    this.#roots = useZeroQuery(
      () => {
        const conversationId = inputs.conversationId();

        return conversationId === undefined
          ? undefined
          : getInitialAgentConversationMessagesQuery({ conversationId });
      },
      () => ({ ttl: "5m" }),
    );
    this.#rootEvents = $derived((this.#roots.current ?? []).toReversed());
    this.turns = new ConversationTurns({
      conversationId: inputs.conversationId,
      rootEvents: () => this.#rootEvents,
      live: () => undefined,
      chatStatus: () => "ready",
      turnSettled: () => !inputs.running(),
      isCompactionPending: () => false,
      pendingMessages: () => NO_PENDING_MESSAGES,
    });

    onDestroy(() => this.turns.dispose());
  }

  get conversationId() {
    return this.#inputs.conversationId();
  }

  get conversationType() {
    return this.#inputs.conversationType();
  }

  get turnPhase() {
    return this.#inputs.running() ? "working" : "settled";
  }

  get turnSettled() {
    return !this.#inputs.running();
  }
}
