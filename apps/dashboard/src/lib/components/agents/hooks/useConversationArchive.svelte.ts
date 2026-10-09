import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { mutators, type queries } from "@reintersect/zero";
import { toast } from "svelte-sonner";
import { useRowSync, useZeroMutation } from "$lib/components/zero";

type Conversation = Pick<
  QueryResultType<typeof queries.ai.conversations>[number],
  "id" | "archivedAt"
>;

class ConversationArchive {
  #conversation: Conversation;
  #rowSync = useRowSync();
  #unarchiveMutation = useZeroMutation(() => ({
    mutator: mutators.ai.unarchiveConversation,
    errorMessage: m.agents_unarchive_failed(),
    onSuccess: ({ id }) => this.#rowSync?.refresh(id),
  }));
  #archiveMutation = useZeroMutation(() => ({
    mutator: mutators.ai.archiveConversation,
    errorMessage: m.agents_archive_failed(),
    onSuccess: ({ id }) => {
      this.#rowSync?.refresh(id);
      toast.success(m.agents_archived_toast(), {
        action: {
          label: m.common_actions_undo(),
          onClick: () => void this.#unarchiveMutation.mutate({ id }),
        },
      });
    },
  }));

  constructor(conversation: () => Conversation) {
    this.#conversation = $derived(conversation());
  }

  get isArchived() {
    return this.#conversation.archivedAt != null;
  }

  archive = () => void this.#archiveMutation.mutate({ id: this.#conversation.id });

  unarchive = () => void this.#unarchiveMutation.mutate({ id: this.#conversation.id });
}

export const useConversationArchive = (conversation: () => Conversation) =>
  new ConversationArchive(conversation);
