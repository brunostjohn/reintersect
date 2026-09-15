import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { TurnPhase } from "$lib/components/agents/model";
import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import type { AgentUserContent } from "./optimisticTurn";
import type { PendingSend } from "./pendingSendTypes";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { onDestroy, tick } from "svelte";
import { toast } from "svelte-sonner";
import { pushState } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { markSendReveal } from "$lib/components/agents/model";
import { useZeroMutation } from "$lib/components/zero";
import { pushOptimisticTurn, removeOptimisticTurn } from "./optimisticTurn";
import { usePendingSendContext } from "./pendingSendContext.svelte";

export interface AttachmentSendOptions {
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
}

interface ComposerSendInputs {
  chat: Chat<AgentUIMessage>;
  chatId: string | undefined;
  generation: GenerationControlState;
  isCompacting: boolean;
  turnPhase: () => TurnPhase;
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
  const pending = usePendingSendContext();
  const lifecycle = new AbortController();
  onDestroy(() => lifecycle.abort());

  const fail = (id: string) => {
    const item = pending.get(id);
    if (item === undefined || item.status === "failed") return;

    pending.set(id, { ...item, status: "failed" });
    const { chat, chatId } = inputs();
    if (
      !lifecycle.signal.aborted &&
      item.mutation.kind === "start" &&
      item.conversationId === (chatId ?? chat.id)
    ) {
      removeOptimisticTurn({
        chat,
        userMessageId: id,
        assistantMessageId: item.mutation.args.assistantMessageId,
      });
    }
    analytics.capture("agent_message_send_failed", {
      conversation_id: item.conversationId,
      message_id: id,
      stage: "submission",
      send_kind: item.mutation.kind,
      elapsed_ms: Math.max(0, Date.now() - item.startedAt),
    });
  };

  const accept = (id: string) => {
    const item = pending.get(id);
    if (item === undefined) return;

    pending.delete(id);
    if (lifecycle.signal.aborted || item.mutation.kind !== "start") return;
    const { chat, chatId, onGenerationQueued } = inputs();
    if (item.conversationId !== (chatId ?? chat.id)) return;
    onGenerationQueued();
  };

  const startMutation = useZeroMutation(() => ({
    mutator: mutators.ai.startGeneration,
    settlement: "authoritative",
    onSuccess: (args) => accept(args.userMessage.id),
    onError: (_failure, args) => fail(args.userMessage.id),
  }));
  const enqueueMutation = useZeroMutation(() => ({
    mutator: mutators.ai.enqueueMessage,
    settlement: "authoritative",
    onSuccess: (args) => accept(args.id),
    onError: (_failure, args) => fail(args.id),
  }));
  const steerMutation = useZeroMutation(() => ({
    mutator: mutators.ai.steerGeneration,
    settlement: "authoritative",
    onSuccess: (args) => accept(args.userMessage.id),
    onError: (_failure, args) => fail(args.userMessage.id),
  }));
  const compactNow = useZeroMutation(() => ({
    mutator: mutators.ai.compactConversation,
    errorMessage: "Couldn't compact the conversation",
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  const bankCompaction = useZeroMutation(() => ({
    mutator: mutators.ai.enqueueCompaction,
    errorMessage: "Couldn't queue the compaction",
  }));

  const dispatch = (item: PendingSend) => {
    const { chat, chatId } = inputs();
    const { mutation } = item;
    if (mutation.kind === "queue") {
      void enqueueMutation.mutate($state.snapshot(mutation.args));
      return;
    }
    if (mutation.kind === "steer") {
      void steerMutation.mutate($state.snapshot(mutation.args));
      return;
    }
    if (item.conversationId === (chatId ?? chat.id)) {
      removeOptimisticTurn({
        chat,
        userMessageId: item.id,
        assistantMessageId: mutation.args.assistantMessageId,
      });
      pushOptimisticTurn({
        chat,
        userMessageId: item.id,
        assistantMessageId: mutation.args.assistantMessageId,
        content: mutation.args.userMessage.content,
        startedAt: item.startedAt,
      });
    }
    void startMutation.mutate($state.snapshot(mutation.args));
  };

  const retry = (id: string) => {
    const item = pending.get(id);
    if (item?.status !== "failed") return;

    pending.set(id, { ...item, status: "sending" });
    dispatch(item);
  };

  const submit = async (
    kind: PendingSend["mutation"]["kind"],
    content: AgentUserContent,
    attachments?: AttachmentSendOptions,
  ) => {
    const {
      chat,
      chatId,
      modelId,
      modelVendor,
      modelReasoningEffort,
      lastQueuedPosition,
      onConversationCreated,
      onScrollToEnd,
    } = inputs();
    if (!(modelId && modelVendor)) return "rejected";

    const conversationId = chatId ?? chat.id;
    const messageId = attachments?.userMessageId ?? createId();
    const assistantMessageId = createId();
    const streamId = createId();
    const participantId = createId();
    const queueRowId = createId();
    const now = Date.now();
    const eventId = createUlid(now);
    const assistantEventId = createUlid(now + 1);
    const startedAt = markSendReveal({ userMessageId: messageId, assistantMessageId });
    const posthogSessionId = currentAnalyticsSessionId();
    const position = nextQueuePosition(lastQueuedPosition);
    const attachmentIds = [...(attachments?.attachmentIds ?? [])];
    const generationArgs = {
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
    };
    const message: AgentUIMessage = {
      id: messageId,
      role: "user",
      parts: [{ type: "data-userContent", data: content }],
    };

    const mutation =
      kind === "queue"
        ? {
            kind,
            args: {
              conversationId,
              id: messageId,
              content,
              position,
              participantId,
              attachmentIds,
            },
          }
        : { kind, args: { ...generationArgs, queueRowId, attachmentIds } };
    const receipt: PendingSend = {
      id: messageId,
      conversationId,
      message,
      mutation,
      status: "sending",
      startedAt,
    };
    pending.set(messageId, receipt);
    if (chatId === undefined) {
      pushState(resolve(`/agents/${conversationId}`), {
        activeAgentConversationId: conversationId,
      });
      onConversationCreated(conversationId);
    }
    dispatch(receipt);
    await tick();
    if (inputs().chat === chat) onScrollToEnd();
    return "pending";
  };

  const send = async (content: AgentUserContent, attachments?: AttachmentSendOptions) => {
    const { chatId, generation, isCompacting } = inputs();
    if (generationBusy(generation) || isCompacting) {
      return chatId === undefined ? "rejected" : await submit("queue", content, attachments);
    }
    return await submit("start", content, attachments);
  };

  const steer = async (content: AgentUserContent, attachments?: AttachmentSendOptions) => {
    const { chatId, generation } = inputs();
    if (chatId === undefined || !generation.isGenerating || generation.isStopping)
      return "rejected";
    return await submit("steer", content, attachments);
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

    if (turnPhase() === "awaiting-user") {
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
    steer,
    sendText,
    compact,
    retry,
    hasPendingConversation: (id: string) =>
      [...pending.values()].some((item) => item.conversationId === id),
    reconcile: (events: readonly ConversationEventRow[]) => {
      events.forEach(({ userMessage: message }) => {
        if (message == null) return;
        const item = pending.get(message.id);
        if (item?.status !== "failed") return;
        const ids = item.mutation.args.attachmentIds ?? [];
        if (ids.length === 0) return;
        const finalizedIds = new Set(
          (message.attachments ?? []).flatMap(({ fileUpload }) =>
            fileUpload?.objectUrl !== undefined && !fileUpload.objectUrl.startsWith("unfinished/")
              ? [fileUpload.id]
              : [],
          ),
        );
        if (ids.every((id) => finalizedIds.has(id))) pending.delete(item.id);
      });
    },
    pendingMessage: (id: string) => pending.get(id),
    get pendingMessages() {
      const { chat, chatId } = inputs();
      return [...pending.values()]
        .filter(
          (item) =>
            item.conversationId === (chatId ?? chat.id) &&
            (item.mutation.kind !== "queue" || item.status === "failed"),
        )
        .map((item) => item.message);
    },
    get canSend() {
      const { generation, isCompacting, modelId, modelVendor, chatId, chat } = inputs();
      if (!(modelId && modelVendor)) return false;
      if (generationBusy(generation) || isCompacting) return chatId !== undefined;
      if (
        [...pending.values()].some(
          (item) => item.conversationId === (chatId ?? chat.id) && item.status === "sending",
        )
      )
        return false;
      return true;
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
