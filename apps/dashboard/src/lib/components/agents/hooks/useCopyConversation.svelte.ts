import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Duration, Effect } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import { useZeroMutation } from "$lib/components/zero";
import { useAgentConversationPrefetch } from "$lib/prefetches/useAgentConversationPrefetch.svelte";

const FORK_SUCCESS_DURATION = Duration.seconds(1);

class CopyConversation {
  #conversationId: string | undefined;
  #errorMessage = $state<string>();
  #destinationId = $state<string>();
  #isSuccess = $state(false);
  #copyMutation = useZeroMutation(() => ({
    mutator: mutators.ai.copyConversation,
    errorMessage: this.#errorMessage,
    settlement: "authoritative",
    onMutate: ({ newConversationId, throughAssistantMessageId }) => {
      this.#destinationId = newConversationId;
      this.#isSuccess = false;

      return throughAssistantMessageId === undefined
        ? toast.loading(m.agents_copy_conversation_pending())
        : undefined;
    },
    onSuccess: async ({ newConversationId, throughAssistantMessageId }, toastId) => {
      if (throughAssistantMessageId !== undefined) {
        this.#isSuccess = true;
        await Effect.runPromise(Effect.sleep(FORK_SUCCESS_DURATION));
      }

      const destination = resolve(`/agents/${newConversationId}`);
      const openedMessage =
        throughAssistantMessageId === undefined
          ? m.agents_copy_conversation_opened()
          : m.agents_fork_opened();
      const createdMessage =
        throughAssistantMessageId === undefined
          ? m.agents_copy_conversation_opened()
          : m.agents_fork_created();
      const open = async () => {
        await goto(destination);
        const arrived = page.url.pathname === destination;

        toast.success(arrived ? openedMessage : createdMessage, {
          action: arrived
            ? undefined
            : { label: m.common_actions_open(), onClick: () => void open() },
        });
      };

      await open();
      if (toastId !== undefined) toast.dismiss(toastId);
      this.#destinationId = undefined;
      this.#isSuccess = false;
    },
    onError: (_failure, _args, toastId) => {
      if (toastId !== undefined) toast.dismiss(toastId);
      this.#destinationId = undefined;
      this.#isSuccess = false;
    },
  }));

  constructor(conversationId: () => string | undefined) {
    this.#conversationId = $derived(conversationId());
    useAgentConversationPrefetch(() => ({ id: this.#destinationId, ttl: "5m" }));
  }

  get isPending() {
    return this.#copyMutation.isPending;
  }

  get isSuccess() {
    return this.#isSuccess;
  }

  copy = () => this.#copy();

  fork = (assistantMessageId: string) => this.#copy(assistantMessageId);

  #copy = (throughAssistantMessageId?: string) => {
    const sourceConversationId = this.#conversationId;
    if (sourceConversationId === undefined || this.isPending) return;

    this.#errorMessage =
      throughAssistantMessageId === undefined
        ? m.agents_copy_conversation_failed()
        : m.agents_fork_conversation_failed();

    return this.#copyMutation.mutate({
      sourceConversationId,
      newConversationId: createId(),
      participantId: createId(),
      readStateId: createId(),
      ...(throughAssistantMessageId === undefined ? {} : { throughAssistantMessageId }),
    });
  };
}

export const useCopyConversation = (conversationId: () => string | undefined) =>
  new CopyConversation(conversationId);
