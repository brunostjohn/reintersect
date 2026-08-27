import type { QueryResultType } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators, type queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { isConversationGenerating } from "$lib/components/agents/generationStatus.svelte";
import { useAuthContext } from "$lib/components/authGuard/context";

type Conversation = QueryResultType<typeof queries.ai.conversations>[number];

export type UnreadVariant = "self" | "other";

class ConversationReadState {
  #z = useZero();
  #auth = useAuthContext();
  #conversation: Conversation;
  #lastReadAt: number;
  #markedUnreadAt: number | null;
  #lastRespondedAt: number;
  #lastRespondedById: string | null;
  #isStreaming: boolean;

  constructor(conversation: () => Conversation) {
    this.#conversation = $derived(conversation());
    this.#lastReadAt = $derived(this.#conversation.readStates?.lastReadAt ?? 0);
    this.#markedUnreadAt = $derived(this.#conversation.readStates?.markedUnreadAt ?? null);
    this.#lastRespondedAt = $derived(this.#conversation.lastRespondedAt ?? 0);
    this.#lastRespondedById = $derived(this.#conversation.lastRespondedById ?? null);
    this.#isStreaming = $derived(isConversationGenerating(this.#conversation));
  }

  get isRead() {
    return this.#markedUnreadAt === null && this.#lastRespondedAt <= this.#lastReadAt;
  }

  get hasUnread() {
    return !(this.#isStreaming || this.isRead);
  }

  get unreadVariant(): UnreadVariant | undefined {
    if (!this.hasUnread) return undefined;
    if (this.#markedUnreadAt !== null) return "self";

    return this.#lastRespondedById !== null && this.#lastRespondedById !== this.#auth.memberId
      ? "other"
      : "self";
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
