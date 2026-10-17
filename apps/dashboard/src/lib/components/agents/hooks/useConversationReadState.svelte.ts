import type { QueryResultType } from "@reintersect/database/zero";
import type { UnreadResponseOptions } from "./unreadResponse";
import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators, type queries } from "@reintersect/zero";
import { type ConversationTurnStateSource, conversationTurnState } from "@reintersect/zero/helpers";
import { useZero } from "@reintersect/zero-svelte";
import { isConversationGenerating } from "$lib/components/agents/model";
import { useAuthContext } from "$lib/components/authGuard/context";
import { hasUnreadResponse, isResponseRead } from "./unreadResponse";

type Conversation = Pick<
  QueryResultType<typeof queries.ai.conversations>[number],
  "id" | "readStates" | "lastRespondedAt" | "lastRespondedById"
> &
  ConversationTurnStateSource;

export type UnreadVariant = "self" | "other";

class ConversationReadState {
  #z = useZero();
  #auth = useAuthContext();
  #conversation: Conversation;
  #lastRespondedById: string | null;
  #isStreaming: boolean;
  #facts: UnreadResponseOptions;

  constructor(conversation: () => Conversation) {
    this.#conversation = $derived(conversation());
    this.#lastRespondedById = $derived(this.#conversation.lastRespondedById ?? null);
    this.#isStreaming = $derived(
      isConversationGenerating(conversationTurnState(this.#conversation)),
    );
    this.#facts = $derived({
      lastReadAt: this.#conversation.readStates?.lastReadAt ?? 0,
      markedUnreadAt: this.#conversation.readStates?.markedUnreadAt ?? null,
      lastRespondedAt: this.#conversation.lastRespondedAt ?? 0,
      isStreaming: this.#isStreaming,
    });
  }

  get isRead() {
    return isResponseRead(this.#facts);
  }

  get hasUnread() {
    return hasUnreadResponse(this.#facts);
  }

  get unreadVariant(): UnreadVariant | undefined {
    if (!this.hasUnread) return undefined;
    if (this.#facts.markedUnreadAt !== null) return "self";

    return this.#lastRespondedById !== null && this.#lastRespondedById !== this.#auth.memberId
      ? "other"
      : "self";
  }

  get canToggle() {
    return !this.#isStreaming && this.#facts.lastRespondedAt > 0;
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
