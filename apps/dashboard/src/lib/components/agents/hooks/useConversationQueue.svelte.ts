import type { ConversationType } from "@reintersect/database/browser";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { getAgentConversationOpenQueries, mutators } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { toast } from "svelte-sonner";
import { markSendReveal } from "$lib/components/agents/model";
import { useZeroMutation } from "$lib/components/zero";

interface ConversationQueueInputs {
  conversationId: string | undefined;
  conversationType: ConversationType;
  generation: GenerationControlState;
  modelId: string | null | undefined;
  modelVendor: (typeof ModelProviderSchema)["Type"] | null | undefined;
  modelReasoningEffort: ReasoningEffort | undefined;
}

interface ReorderOptions {
  readonly id: string;
  readonly position: string;
  readonly beforeId: string | null;
  readonly afterId: string | null;
}

export class ConversationQueueState {
  readonly #inputs: () => ConversationQueueInputs;
  readonly #rows;
  readonly #items;
  readonly #lastPosition;

  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.ai.removeQueuedMessage,
    errorMessage: m.agents_queue_remove_failed(),
    key: (args: { id: string }) => args.id,
  }));

  readonly #reorder = useZeroMutation(() => ({
    mutator: mutators.ai.reorderQueuedMessage,
    errorMessage: m.agents_queue_reorder_failed(),
    key: (args: { id: string }) => args.id,
  }));

  readonly #sendNow = useZeroMutation(() => ({
    mutator: mutators.ai.sendQueuedMessageNow,
    errorMessage: m.agents_queue_send_now_failed(),
    key: (args: { queuedMessageId: string }) => args.queuedMessageId,
  }));

  readonly #compactNow = useZeroMutation(() => ({
    mutator: mutators.ai.compactConversation,
    errorMessage: m.agents_queue_compact_failed(),
    key: (args: { queuedMessageId?: string }) => args.queuedMessageId ?? "",
  }));

  readonly #resume = useZeroMutation(() => ({
    mutator: mutators.ai.resumeQueue,
    errorMessage: m.agents_queue_resume_failed(),
    key: (args: { conversationId: string }) => args.conversationId,
  }));

  constructor(inputs: () => ConversationQueueInputs) {
    this.#inputs = inputs;

    const rows = useZeroQuery(
      () => {
        const { conversationId } = inputs();

        return conversationId === undefined
          ? undefined
          : getAgentConversationOpenQueries({ conversationId }).queuedMessages;
      },
      () => ({ ttl: "5m" }),
    );

    this.#rows = rows;
    this.#items = $derived(rows.current ?? []);
    this.#lastPosition = $derived(this.#items.at(-1)?.position ?? null);
  }

  get items() {
    return this.#items;
  }

  get count() {
    return this.#items.length;
  }

  get lastPosition() {
    return this.#lastPosition;
  }

  get unavailable() {
    return this.#rows.error !== undefined;
  }

  isPendingFor(id: string) {
    return (
      this.#remove.isPendingFor(id) ||
      this.#reorder.isPendingFor(id) ||
      this.#sendNow.isPendingFor(id) ||
      this.#compactNow.isPendingFor(id)
    );
  }

  retry() {
    this.#rows.refetch();
  }

  resume() {
    const { conversationId } = this.#inputs();

    if (conversationId === undefined) return;

    void this.#resume.mutate({ conversationId });
  }

  remove(id: string) {
    const { conversationId } = this.#inputs();

    if (conversationId === undefined) return;

    void this.#remove.mutate({ conversationId, id });
  }

  reorder({ id, position, beforeId, afterId }: ReorderOptions) {
    const { conversationId } = this.#inputs();

    if (conversationId === undefined) return;

    void this.#reorder.mutate({ conversationId, id, position, beforeId, afterId });
  }

  sendNow(queuedMessageId: string) {
    const {
      conversationId,
      conversationType,
      generation,
      modelId,
      modelVendor,
      modelReasoningEffort,
    } = this.#inputs();
    const turnActive = generation.isGenerating || generation.isPending || generation.isStopping;

    if (conversationId === undefined || !(modelId && modelVendor)) return;

    if (this.#items.some((item) => item.id === queuedMessageId && item.kind === "Compact")) {
      if (turnActive) {
        toast.info(m.agents_queue_stop_turn_to_compact());
        return;
      }

      void this.#compactNow.mutate({
        conversationId,
        queuedMessageId,
        systemEventId: createId(),
        eventId: createUlid(Date.now()),
        participantId: createId(),
        modelProvider: modelVendor,
        modelId,
        reasoningEffort: modelReasoningEffort,
      });
      return;
    }

    if (turnActive && !AGENT_CAPABILITIES[conversationType].steer) return;

    const assistantMessageId = createId();
    const now = Date.now();
    const startedAt = markSendReveal({ userMessageId: queuedMessageId, assistantMessageId });

    void this.#sendNow.mutate({
      conversationId,
      queuedMessageId,
      userMessageId: queuedMessageId,
      streamId: createId(),
      eventId: createUlid(now),
      assistantMessageId,
      assistantEventId: createUlid(now + 1),
      participantId: createId(),
      startedAt,
      modelProvider: modelVendor,
      modelId,
      reasoningEffort: modelReasoningEffort,
    });
  }
}

export const useConversationQueue = (inputs: () => ConversationQueueInputs) =>
  new ConversationQueueState(inputs);

export type QueuedMessageItem = ConversationQueueState["items"][number];
