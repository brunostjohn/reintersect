<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open: boolean;
    replyId: string;
    onDeleted: () => void;
  }

  let { open = $bindable(), replyId, onDeleted }: Props = $props();

  const rowSync = useRowSync();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(replyId);

  const deleteReply = useZeroMutation(() => ({
    mutator: mutators.comment.delete,
    key: ({ id }) => id,
    errorMessage: "Failed to delete reply",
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
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the reply and remove all data
        associated with it. This includes all replies, and other data. We cannot recover this data
        once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleteReply.isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        disabled={deleteReply.isPending}
        onclick={handleDelete}
      >
        {#if deleteReply.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          Deleting…
        {:else}
          Delete my reply
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
