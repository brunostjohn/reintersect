import type { Chat } from "@ai-sdk/svelte";
import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { ConversationMessageMeta } from "$lib/components/agents/model";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { captureException } from "@sentry/sveltekit";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { errorRecovery } from "$lib/components/agents/parts/agentErrorPresentation";

interface UseTurnRewriteInputs {
  chat: Chat<AgentUIMessage>;
  conversationId: string | undefined;
  latestTurnCompacted: boolean;
  messageMeta: ReadonlyMap<string, ConversationMessageMeta>;
  turnSettled: boolean;
  uiMessages: AgentUIMessage[];
  onGenerationQueued: () => void;
  onGenerationRejected: (error: unknown) => void;
}

interface ResendEditedMessageOptions {
  content: JSONContent;
  userMessageId: string;
}

export class TurnRewriteState {
  readonly #inputs: () => UseTurnRewriteInputs;
  readonly #z = useZero();
  #inFlight = false;

  constructor(inputs: () => UseTurnRewriteInputs) {
    this.#inputs = inputs;
  }

  get canRewrite() {
    const { conversationId, latestTurnCompacted, turnSettled } = this.#inputs();

    return turnSettled && !latestTurnCompacted && conversationId !== undefined && !this.#inFlight;
  }

  regenerate = async (assistantMessageId: string) => {
    const { chat, conversationId, messageMeta, uiMessages } = this.#inputs();

    if (!this.canRewrite || conversationId === undefined) return;

    const userMessage = uiMessages.findLast((message) => message.role === "user");
    const eventId = userMessage && messageMeta.get(userMessage.id)?.eventId;

    if (!eventId) return;

    this.#inFlight = true;

    try {
      chat.messages = $state.snapshot(uiMessages) as AgentUIMessage[];

      const { server } = this.#z.mutate(
        mutators.ai.regenerateAssistantMessage({ conversationId, assistantMessageId }),
      );
      const trimmed = await server.catch((error: unknown) => ({ type: "error" as const, error }));

      if (trimmed.type === "error") {
        captureException(trimmed.error);
        return;
      }

      await chat.regenerate({
        messageId: assistantMessageId,
        body: { streamId: createId(), assistantMessageId: createId(), eventId },
      });
    } finally {
      this.#inFlight = false;
    }
  };

  continueReply = async (assistantMessageId: string) => {
    const { conversationId, onGenerationQueued, onGenerationRejected } = this.#inputs();

    if (!this.canRewrite || conversationId === undefined) return;

    this.#inFlight = true;

    try {
      const { server } = this.#z.mutate(
        mutators.ai.continueGeneration({
          conversationId,
          assistantMessageId,
          streamId: createId(),
          posthogSessionId: currentAnalyticsSessionId(),
        }),
      );
      const staged = await server.catch((error: unknown) => ({ type: "error" as const, error }));

      if (staged.type === "error") {
        onGenerationRejected(staged.error);
        return;
      }

      onGenerationQueued();
    } finally {
      this.#inFlight = false;
    }
  };

  retryReply = (assistantMessageId: string, error: AgentErrorData) =>
    errorRecovery(error.kind) === "regenerate"
      ? this.regenerate(assistantMessageId)
      : this.continueReply(assistantMessageId);

  resendEditedMessage = async ({ content, userMessageId }: ResendEditedMessageOptions) => {
    const { chat, conversationId, messageMeta, uiMessages } = this.#inputs();

    if (!this.canRewrite || conversationId === undefined) return false;

    const eventId = messageMeta.get(userMessageId)?.eventId;

    if (!eventId) return false;

    this.#inFlight = true;

    try {
      chat.messages = $state.snapshot(uiMessages) as AgentUIMessage[];

      const { server } = this.#z.mutate(
        mutators.ai.editUserMessage({ conversationId, userMessageId, content }),
      );
      const edited = await server.catch((error: unknown) => ({ type: "error" as const, error }));

      if (edited.type === "error") {
        captureException(edited.error);
        return false;
      }

      await chat.sendMessage(
        {
          messageId: userMessageId,
          role: "user",
          parts: [{ type: "data-userContent", data: content }],
        },
        { body: { streamId: createId(), assistantMessageId: createId(), eventId } },
      );

      return true;
    } finally {
      this.#inFlight = false;
    }
  };
}

export const useTurnRewrite = (inputs: () => UseTurnRewriteInputs) => new TurnRewriteState(inputs);
