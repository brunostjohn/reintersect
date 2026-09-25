<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";
  import { isOwnedBy } from "$lib/identity/actorIdentity";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open: boolean;
    replyId: string;
    authorId: string;
    authorName: string;
    onDeleted: () => void;
  }

  let { open = $bindable(), replyId, authorId, authorName, onDeleted }: Props = $props();

  const auth = useAuthContext();
  const isAuthor = $derived(isOwnedBy(authorId, auth.memberId));

  const rowSync = useRowSync();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(replyId);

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
    if (deleteReply.isPendingFor(replyId)) return;

    void deleteReply.mutate({ id: replyId });
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content escapeKeydownBehavior={deleteReply.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description>
        {#if isAuthor}
          {m.circles_delete_reply_description_own()}
        {:else}
          {m.circles_delete_reply_description_other({ authorName })}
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
