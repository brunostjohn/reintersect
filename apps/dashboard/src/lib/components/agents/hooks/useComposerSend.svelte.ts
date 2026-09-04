import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { TurnPhase } from "$lib/components/agents/model";
import type { AgentUserContent } from "./optimisticTurn";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { useZero } from "@reintersect/zero-svelte";
import { tick } from "svelte";
import { toast } from "svelte-sonner";
import { pushState } from "$app/navigation";
import { resolve } from "$app/paths";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { markSendReveal } from "$lib/components/agents/model";
import { useZeroMutation } from "$lib/components/zero";
import { pushOptimisticTurn, removeOptimisticTurn } from "./optimisticTurn";

export interface AttachmentSendOptions {
  readonly userMessageId: string;
  readonly finalize: () => Promise<readonly string[]>;
}

interface StartTurnOptions {
  readonly content: AgentUserContent;
  readonly attachments: AttachmentSendOptions | undefined;
  readonly modelId: string;
  readonly modelVendor: (typeof ModelProviderSchema)["Type"];
}

const finalizeAttachments = async (attachments: AttachmentSendOptions | undefined) => {
  if (attachments === undefined) return [];

  return await attachments.finalize().catch(() => {
    toast.error("Couldn't prepare your attachments. Try again.");
    return undefined;
  });
};

interface ComposerSendInputs {
  chat: Chat<AgentUIMessage>;
  chatId: string | undefined;
  generation: GenerationControlState;
  isCompacting: boolean;
  turnPhase: TurnPhase;
  hasHistory: boolean;
  modelId: string | null | undefined;
  modelVendor: (typeof ModelProviderSchema)["Type"] | null | undefined;
  modelReasoningEffort: ReasoningEffort | undefined;
  lastQueuedPosition: string | null;
  onConversationCreated: (id: string) => void;
  onConversationCreateFailed: () => void;
  onGenerationQueued: () => void;
  onGenerationRejected: (error: unknown) => void;
  onScrollToEnd: () => void;
}

const generationBusy = (generation: GenerationControlState) =>
  generation.isGenerating || generation.isPending || generation.isStopping;

export const createComposerSend = (inputs: () => ComposerSendInputs) => {
  const z = useZero();
  const compactNow = useZeroMutation(() => ({
    mutator: mutators.ai.compactConversation,
    errorMessage: "Couldn't compact the conversation",
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  const bankCompaction = useZeroMutation(() => ({
    mutator: mutators.ai.enqueueCompaction,
    errorMessage: "Couldn't queue the compaction",
  }));

  const enqueue = async (
    conversationId: string,
    content: AgentUserContent,
    attachments?: AttachmentSendOptions,
  ) => {
    const { lastQueuedPosition, onGenerationRejected } = inputs();

    const attachmentIds = await finalizeAttachments(attachments);

    if (attachmentIds === undefined) return "rejected";

    const { server } = z.mutate(
      mutators.ai.enqueueMessage({
        conversationId,
        id: attachments?.userMessageId ?? createId(),
        content,
        position: nextQueuePosition(lastQueuedPosition),
        participantId: createId(),
        attachmentIds,
      }),
    );

    const result = await server.catch((error: unknown) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      onGenerationRejected(result.error);
      return "rejected";
    }

    return "enqueued";
  };

  const startTurn = async ({ content, attachments, modelId, modelVendor }: StartTurnOptions) => {
    const {
      chat,
      chatId,
      modelReasoningEffort,
      onConversationCreated,
      onConversationCreateFailed,
      onGenerationQueued,
      onGenerationRejected,
      onScrollToEnd,
    } = inputs();

    const conversationId = chatId ?? chat.id;

    const attachmentIds = await finalizeAttachments(attachments);

    if (attachmentIds === undefined) return "rejected";

    if (!chatId) {
      pushState(resolve(`/agents/${chat.id}`), { activeAgentConversationId: chat.id });
      onConversationCreated(chat.id);
    }

    const unwindFirstSend = () => {
      if (chatId) return;

      pushState(resolve("/agents"), {});
      onConversationCreateFailed();
    };

    const messageId = attachments?.userMessageId ?? createId();
    const streamId = createId();
    const assistantMessageId = createId();
    const participantId = createId();
    const now = Date.now();
    const eventId = createUlid(now);
    const assistantEventId = createUlid(now + 1);
    const startedAt = markSendReveal({ userMessageId: messageId, assistantMessageId });
    const posthogSessionId = currentAnalyticsSessionId();

    pushOptimisticTurn({
      chat,
      userMessageId: messageId,
      assistantMessageId,
      content,
      startedAt,
    });

    await tick();
    onScrollToEnd();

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
        attachmentIds,
      }),
    );

    const result = await server.catch((error: unknown) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      removeOptimisticTurn({ chat, userMessageId: messageId, assistantMessageId });
      unwindFirstSend();
      onGenerationRejected(result.error);
      return "rejected";
    }

    onGenerationQueued();
    return "queued";
  };

  const send = async (content: AgentUserContent, attachments?: AttachmentSendOptions) => {
    const { chatId, generation, isCompacting, modelId, modelVendor } = inputs();

    if (!(modelId && modelVendor)) return "rejected";

    if (generationBusy(generation) || isCompacting) {
      return chatId === undefined ? "rejected" : await enqueue(chatId, content, attachments);
    }

    return await startTurn({ content, attachments, modelId, modelVendor });
  };

  const steer = async (content: AgentUserContent, attachments?: AttachmentSendOptions) => {
    const {
      chatId,
      generation,
      modelId,
      modelVendor,
      modelReasoningEffort,
      onGenerationRejected,
      onScrollToEnd,
    } = inputs();

    if (!(modelId && modelVendor) || chatId === undefined) return "rejected";
    if (!generation.isGenerating || generation.isStopping) return "rejected";

    const messageId = attachments?.userMessageId ?? createId();
    const assistantMessageId = createId();
    const now = Date.now();
    const startedAt = markSendReveal({ userMessageId: messageId, assistantMessageId });

    const attachmentIds = await finalizeAttachments(attachments);

    if (attachmentIds === undefined) return "rejected";

    const { server } = z.mutate(
      mutators.ai.steerGeneration({
        conversationId: chatId,
        streamId: createId(),
        eventId: createUlid(now),
        assistantMessageId,
        assistantEventId: createUlid(now + 1),
        participantId: createId(),
        startedAt,
        modelProvider: modelVendor,
        modelId,
        reasoningEffort: modelReasoningEffort,
        posthogSessionId: currentAnalyticsSessionId(),
        userMessage: { id: messageId, content },
        attachmentIds,
        queueRowId: createId(),
      }),
    );

    await tick();
    onScrollToEnd();

    const result = await server.catch((error: unknown) => ({ type: "error" as const, error }));

    if (result.type === "error") {
      onGenerationRejected(result.error);
      return "rejected";
    }

    return "steered";
  };

  const compact = async () => {
    const {
      chatId,
      generation,
      isCompacting,
      turnPhase,
      hasHistory,
      modelId,
      modelVendor,
      modelReasoningEffort,
      lastQueuedPosition,
    } = inputs();

    if (!(modelId && modelVendor)) return "rejected";

    if (chatId === undefined || !hasHistory) {
      toast.info("Nothing new to compact");
      return "rejected";
    }

    if (turnPhase === "awaiting-user") {
      toast.info("Answer the pending question before compacting");
      return "rejected";
    }

    if (isCompacting || compactNow.isPendingFor(chatId)) {
      toast.info("Context is already being compacted");
      return "rejected";
    }

    if (generationBusy(generation)) {
      await bankCompaction.mutate({
        conversationId: chatId,
        id: createId(),
        position: nextQueuePosition(lastQueuedPosition),
        participantId: createId(),
      });

      return "banked";
    }

    await compactNow.mutate({
      conversationId: chatId,
      systemEventId: createId(),
      eventId: createUlid(Date.now()),
      participantId: createId(),
      modelProvider: modelVendor,
      modelId,
      reasoningEffort: modelReasoningEffort,
    });

    return "compacting";
  };

  const sendText = (text: string) => {
    const trimmed = text.trim();

    if (trimmed.length === 0) return;

    void send(plainTextDoc(trimmed));
  };

  return {
    send,
    sendText,
    steer,
    compact,
    get canSend() {
      const { generation, isCompacting, modelId, modelVendor, chatId } = inputs();

      if (!(modelId && modelVendor)) return false;

      return !(generationBusy(generation) || isCompacting) || chatId !== undefined;
    },
    get canSteer() {
      const { generation, modelId, modelVendor, chatId } = inputs();

      return (
        Boolean(modelId && modelVendor) &&
        chatId !== undefined &&
        generation.isGenerating &&
        !generation.isStopping
      );
    },
    get canCompact() {
      const { chatId, hasHistory, modelId, modelVendor } = inputs();

      return Boolean(modelId && modelVendor) && chatId !== undefined && hasHistory;
    },
  };
};

export type ComposerSend = ReturnType<typeof createComposerSend>;
