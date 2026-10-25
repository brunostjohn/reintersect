import type { ConversationType } from "@reintersect/database/browser";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { AutoShareIntent } from "$lib/components/agents/conversation/draftSharing.svelte";
import type { AgentChat } from "$lib/components/agents/live";
import type { TurnPhase } from "$lib/components/agents/model";
import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import type { AgentUserContent } from "./optimisticTurn";
import type { PendingSend } from "./pendingSendTypes";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { nextQueuePosition } from "@reintersect/zero/mutations";
import { onDestroy, tick } from "svelte";
import { toast } from "svelte-sonner";
import { pushState } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { useZeroMutation } from "$lib/components/zero";
import { pushOptimisticTurn, removeOptimisticTurn } from "./optimisticTurn";
import { usePendingSendContext } from "./pendingSendContext.svelte";
import { buildStartGenerationArgs } from "./startGenerationArgs";

export interface AttachmentSendOptions {
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
}

interface ComposerSendInputs {
  chat: AgentChat;
  chatId: string | undefined;
  conversationType: ConversationType;
  generation: GenerationControlState;
  isCompacting: boolean;
  turnPhase: () => TurnPhase;
  hasHistory: boolean;
  modelId: string | null | undefined;
  modelVendor: (typeof ModelProviderSchema)["Type"] | null | undefined;
  modelReasoningEffort: ReasoningEffort | undefined;
  lastQueuedPosition: string | null;
  autoShare: AutoShareIntent | undefined;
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
      agent_kind: item.conversationType,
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
    notifyError: false,
    onSuccess: (args) => accept(args.userMessage.id),
    onError: (_failure, args) => fail(args.userMessage.id),
  }));
  const enqueueMutation = useZeroMutation(() => ({
    mutator: mutators.ai.enqueueMessage,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: (args) => accept(args.id),
    onError: (_failure, args) => fail(args.id),
  }));
  const steerMutation = useZeroMutation(() => ({
    mutator: mutators.ai.steerGeneration,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: (args) => accept(args.userMessage.id),
    onError: (_failure, args) => fail(args.userMessage.id),
  }));
  const compactNow = useZeroMutation(() => ({
    mutator: mutators.ai.compactConversation,
    errorMessage: m.agents_compact_failed(),
    key: (args: { conversationId: string }) => args.conversationId,
  }));
  const bankCompaction = useZeroMutation(() => ({
    mutator: mutators.ai.enqueueCompaction,
    errorMessage: m.agents_compact_queue_failed(),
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
        content: $state.snapshot(mutation.args.userMessage.content),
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
      conversationType,
      modelId,
      modelVendor,
      modelReasoningEffort,
      lastQueuedPosition,
      autoShare,
      onConversationCreated,
      onScrollToEnd,
    } = inputs();
    if (!(modelId && modelVendor)) return "rejected";

    const conversationId = chatId ?? chat.id;
    const attachmentIds = [...(attachments?.attachmentIds ?? [])];
    const { start, receipt: startReceipt } = buildStartGenerationArgs({
      conversationId,
      conversationType,
      content,
      model: { modelId, provider: modelVendor, reasoningEffort: modelReasoningEffort },
      attachmentIds,
      now: Date.now(),
      posthogSessionId: currentAnalyticsSessionId(),
      messageId: attachments?.userMessageId,
      autoShare: chatId === undefined ? autoShare : undefined,
    });
    const messageId = startReceipt.id;
    const position = nextQueuePosition(lastQueuedPosition);
    const mutation: PendingSend["mutation"] =
      kind === "queue"
        ? {
            kind,
            args: {
              conversationId,
              id: messageId,
              content,
              position,
              participantId: start.participantId,
              attachmentIds,
            },
          }
        : { kind, args: start };
    const receipt: PendingSend = { ...startReceipt, mutation };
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
    const { chatId, conversationType, generation } = inputs();
    if (!AGENT_CAPABILITIES[conversationType].steer) return "rejected";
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
      toast.info(m.agents_compact_nothing_new());
      return "rejected";
    }

    if (turnPhase() === "awaiting-user") {
      toast.info(m.agents_compact_pending_question());
      return "rejected";
    }

    if (isCompacting || compactNow.isPendingFor(chatId)) {
      toast.info(m.agents_compact_already_running());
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
      const { conversationType, generation, modelId, modelVendor, chatId } = inputs();
      return (
        AGENT_CAPABILITIES[conversationType].steer &&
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
