<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { findAgentBlocks } from "@reintersect/tiptap/isomorphic";
  import { AlertDialog, Skeleton } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";
  import { actorIdentity, isOwnedBy } from "$lib/identity/actorIdentity";
  import { useAgentNoun } from "$lib/preferences";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open: boolean;
    reply: ConversationEventReply;
    onDeleted: () => void;
  }

  let { open = $bindable(), reply, onDeleted }: Props = $props();

  const auth = useAuthContext();
  const agentNoun = useAgentNoun();

  const isAuthor = $derived(isOwnedBy(reply.authorId, auth.memberId));
  const author = $derived(actorIdentity(reply.author, { fallbackId: reply.authorId }));
  const firstBlockKind = $derived(findAgentBlocks(reply.content as JSONContent)[0]?.kind);
  const description = $derived.by(() => {
    if (author.kind === "agent" && firstBlockKind === "run") {
      return m.circles_delete_agent_reply_description_run({ noun: agentNoun.lower });
    }
    if (author.kind === "agent" && firstBlockKind === "decision") {
      return m.circles_delete_agent_reply_description_decision();
    }
    if (author.kind === "agent") return m.circles_delete_agent_reply_description();
    if (isAuthor) return m.circles_delete_reply_description_own();
    if (!author.name) return undefined;

    return m.circles_delete_reply_description_other({ authorName: author.name });
  });

  const rowSync = useRowSync();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(reply.id);

  const deleteReply = useZeroMutation(() => ({
    mutator: mutators.comment.delete,
    key: ({ id }) => id,
    errorMessage: m.circles_delete_reply_failed(),
    onSuccess: () => {
      onDeleted();
      open = false;
    },
    onServerSettled: (outcome, { id }) => {
      if (outcome.type !== "success") return;

      editDrafts.cancel(commentEditKey(id));
    },
  }));

  const handleDelete = () => {
    if (deleteReply.isPendingFor(reply.id)) return;

    void deleteReply.mutate({ id: reply.id });
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content escapeKeydownBehavior={deleteReply.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description>
        {#if description}
          {description}
        {:else}
          <Skeleton tag="span" class="inline-block h-4 w-full" aria-hidden="true" />
        {/if}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleteReply.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        disabled={deleteReply.isPending}
        onclick={handleDelete}
      >
        {#if deleteReply.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          {m.common_status_deleting()}
        {:else if isAuthor}
          {m.circles_delete_reply_action()}
        {:else}
          {m.circles_reply_delete()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
