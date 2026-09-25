import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { standardErrorHandlerFactory } from "$lib/utils";

class CopyConversation {
  #z = useZero();
  #conversationId: string;
  #pending = $state(false);

  constructor(conversationId: () => string) {
    this.#conversationId = $derived(conversationId());
  }

  get isPending() {
    return this.#pending;
  }

  copy = async () => {
    if (this.#pending) return;

    this.#pending = true;

    const newConversationId = createId();
    const { server } = this.#z.mutate(
      mutators.ai.copyConversation({
        sourceConversationId: this.#conversationId,
        newConversationId,
        participantId: createId(),
        readStateId: createId(),
      }),
    );
    const result = await server;

    this.#pending = false;

    if (result.type !== "success") {
      standardErrorHandlerFactory(m.agents_copy_conversation_failed())(result.error);
      return;
    }

    await goto(resolve(`/agents/${newConversationId}`));
  };
}

export const useCopyConversation = (conversationId: () => string) =>
  new CopyConversation(conversationId);
