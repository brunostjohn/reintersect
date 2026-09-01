import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { useZero } from "@reintersect/zero-svelte";
import { tick } from "svelte";
import { pushState } from "$app/navigation";
import { resolve } from "$app/paths";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { markSendReveal } from "$lib/components/agents/model";

type AgentUserContent = Extract<
  AgentUIMessage["parts"][number],
  { type: "data-userContent" }
>["data"];

interface ComposerSendInputs {
  chat: Chat<AgentUIMessage>;
  chatId: string | undefined;
  generation: GenerationControlState;
  modelId: string | null | undefined;
  modelVendor: (typeof ModelProviderSchema)["Type"] | null | undefined;
  modelReasoningEffort: ReasoningEffort | undefined;
  runTriggeredByMe: boolean;
  onConversationCreated: (id: string) => void;
  onGenerationQueued: () => void;
  onGenerationRejected: (error: unknown) => void;
  onScrollToEnd: () => void;
}

export const createComposerSend = (inputs: () => ComposerSendInputs) => {
  const z = useZero();

  const send = async (content: AgentUserContent) => {
    const {
      chat,
      chatId,
      generation,
      modelId,
      modelVendor,
      modelReasoningEffort,
      runTriggeredByMe,
      onConversationCreated,
      onGenerationQueued,
      onGenerationRejected,
      onScrollToEnd,
    } = inputs();

    if (!(modelId && modelVendor) || generation.isStopping || generation.isPending)
      return "rejected";
    if (generation.isGenerating && !runTriggeredByMe) return "rejected";

    if (generation.isGenerating) await generation.stop();

    const conversationId = chatId ?? chat.id;

    if (!chatId) {
      pushState(resolve(`/agents/${chat.id}`), { activeAgentConversationId: chat.id });
      onConversationCreated(chat.id);
    }

    const messageId = createId();
    const streamId = createId();
    const assistantMessageId = createId();
    const participantId = createId();
    const now = Date.now();
    const eventId = createUlid(now);
    const assistantEventId = createUlid(now + 1);
    const startedAt = markSendReveal({ userMessageId: messageId, assistantMessageId });
    const posthogSessionId = currentAnalyticsSessionId();

    const { server } = z.mutate(
      mutators.ai.startGeneration({
        conversationId,
        streamId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        modelProvider: modelVendor,
        modelId,
        reasoningEffort: modelReasoningEffort,
        posthogSessionId,
        userMessage: { id: messageId, content },
      }),
    );

    const userMessage = {
      id: messageId,
      role: "user" as const,
      parts: [
        {
          type: "data-userContent" as const,
          data: content,
        },
      ],
    } satisfies AgentUIMessage;

    const assistantPlaceholder = assistantPlaceholderMessage(
      assistantMessageId,
      startedAt,
    ) satisfies AgentUIMessage;

    chat.messages = [...chat.messages, userMessage, assistantPlaceholder];

    await tick();
    onScrollToEnd();

    const result = await server.catch((error: unknown) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      chat.messages = chat.messages.filter(
        (message) => message.id !== messageId && message.id !== assistantMessageId,
      );
      onGenerationRejected(result.error);
      return "rejected";
    }

    onGenerationQueued();
    return "queued";
  };

  const sendText = (text: string) => {
    const trimmed = text.trim();

    if (trimmed.length === 0) return;

    void send({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: trimmed }] }],
    });
  };

  return {
    send,
    sendText,
    get canSend() {
      const { generation, modelId, modelVendor, runTriggeredByMe } = inputs();

      return (
        Boolean(modelId && modelVendor) &&
        !generation.isStopping &&
        !generation.isPending &&
        !(generation.isGenerating && !runTriggeredByMe)
      );
    },
  };
};

export type ComposerSend = ReturnType<typeof createComposerSend>;
