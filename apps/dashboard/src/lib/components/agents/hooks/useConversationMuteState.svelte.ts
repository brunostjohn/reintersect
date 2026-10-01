import type { QueryResultType } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators, type queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";

type Conversation = Pick<QueryResultType<typeof queries.ai.conversations>[number], "id" | "mutes">;

class ConversationMuteState {
  #z = useZero();
  #conversation: Conversation;

  constructor(conversation: () => Conversation) {
    this.#conversation = $derived(conversation());
  }

  get isMuted() {
    return this.#conversation.mutes != null;
  }

  toggle = () => {
    const conversationId = this.#conversation.id;

    if (this.isMuted) {
      this.#z.mutate(mutators.ai.unmuteConversation({ conversationId }));
      return;
    }

    this.#z.mutate(mutators.ai.muteConversation({ conversationId, muteId: createId() }));
  };
}

export const useConversationMuteState = (conversation: () => Conversation) =>
  new ConversationMuteState(conversation);
