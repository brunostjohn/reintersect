import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { AgentChat } from "$lib/components/agents/live";
import type { ChatSkeletonEvent } from "./chatSkeletons";
import { createId } from "@paralleldrive/cuid2";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { captureException } from "@sentry/sveltekit";
import { Array, Option, Schema } from "effect";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { errorRecovery } from "$lib/components/agents/parts/agentErrorPresentation";
import { chatSkeletons } from "./chatSkeletons";

interface TurnRewriteEvent extends ChatSkeletonEvent {
  readonly id: string;
  readonly userMessage?: { readonly id: string; readonly content: unknown } | null;
}

interface UseTurnRewriteInputs {
  chat: AgentChat;
  conversationId: string | undefined;
  latestTurnCompacted: boolean;
  turnSettled: boolean;
  rootEvents: readonly TurnRewriteEvent[];
  onGenerationQueued: () => void;
  onGenerationRejected: (error: unknown) => void;
}

interface ResendEditedMessageOptions {
  content: JSONContent;
  userMessageId: string;
}

const plainContent = (content: unknown) =>
  Schema.decodeUnknownOption(JsonContentSchema)($state.snapshot(content));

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
    const { chat, conversationId, rootEvents } = this.#inputs();

    if (!this.canRewrite || conversationId === undefined) return;

    const turn = Option.gen(function* () {
      const index = yield* Array.findLastIndex(
        rootEvents,
        ({ userMessage }) => userMessage != null,
      );
      const event = yield* Array.get(rootEvents, index);
      const prompt = yield* Option.fromNullable(event.userMessage);

      const content = yield* plainContent(prompt.content);

      return { index, eventId: event.id, promptId: prompt.id, content };
    });

    if (Option.isNone(turn)) return;

    const { index, eventId, promptId, content } = turn.value;

    this.#inFlight = true;

    try {
      const userMessage: AgentUIMessage = {
        id: promptId,
        role: "user",
        parts: [{ type: "data-userContent", data: content }],
      };

      chat.messages = [
        ...chatSkeletons(Array.take(rootEvents, index)),
        userMessage,
        { id: assistantMessageId, role: "assistant", parts: [] },
      ];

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
    const { chat, conversationId, rootEvents } = this.#inputs();

    if (!this.canRewrite || conversationId === undefined) return false;

    const eventId = rootEvents.find(({ userMessage }) => userMessage?.id === userMessageId)?.id;
    const edit = plainContent(content);

    if (eventId === undefined || Option.isNone(edit)) return false;

    this.#inFlight = true;

    try {
      chat.messages = chatSkeletons(rootEvents);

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
          parts: [{ type: "data-userContent", data: edit.value }],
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
