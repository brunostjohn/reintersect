import type { QueryResultType } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators, type queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { isConversationGenerating } from "$lib/components/agents/generationStatus.svelte";

type Conversation = QueryResultType<typeof queries.ai.conversations>[number];

class ConversationReadState {
  #z = useZero();
  #conversation: Conversation;
  #lastReadAt: number;
  #markedUnreadAt: number | null;
  #lastRespondedAt: number;
  #isStreaming: boolean;

  constructor(conversation: () => Conversation) {
    this.#conversation = $derived(conversation());
    this.#lastReadAt = $derived(this.#conversation.readStates?.lastReadAt ?? 0);
    this.#markedUnreadAt = $derived(this.#conversation.readStates?.markedUnreadAt ?? null);
    this.#lastRespondedAt = $derived(this.#conversation.lastRespondedAt ?? 0);
    this.#isStreaming = $derived(isConversationGenerating(this.#conversation));
  }

  get isRead() {
    return this.#markedUnreadAt === null && this.#lastRespondedAt <= this.#lastReadAt;
  }

  get hasUnread() {
    return !(this.#isStreaming || this.isRead);
  }

  get canToggle() {
    return !this.#isStreaming && this.#lastRespondedAt > 0;
  }

  toggle = () => {
    const conversationId = this.#conversation.id;

    if (this.isRead) {
      this.#z.mutate(
        mutators.ai.markConversationUnread({ conversationId, readStateId: createId() }),
      );
      return;
    }

    this.#z.mutate(
      mutators.ai.markConversationRead({
        conversationId,
        readStateId: createId(),
        lastReadAt: Date.now(),
      }),
    );
    this.#z.mutate(
      mutators.notifications.markReadByReadKey({
        readKey: NotificationKeys.agentConversation(conversationId),
      }),
    );
  };
}

export const useConversationReadState = (conversation: () => Conversation) =>
  new ConversationReadState(conversation);
