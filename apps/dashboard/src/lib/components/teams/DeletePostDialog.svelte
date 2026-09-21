<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open: boolean;
    postId: string;
    teamSlug: string;
    redirectToCircleAfterDelete?: boolean;
  }

  let {
    open = $bindable(),
    postId,
    teamSlug,
    redirectToCircleAfterDelete = false,
  }: Props = $props();

  const rowSync = useRowSync();

  const deletePost = useZeroMutation(() => ({
    mutator: mutators.post.delete,
    key: (args) => args.postId,
    errorMessage: "Failed to delete conversation",
    onSuccess: async (args) => {
      rowSync?.remove([args.postId]);
      open = false;

      if (redirectToCircleAfterDelete) {
        await goto(resolve(`/circles/${args.teamSlug}`));
      }
    },
    onServerSettled: (outcome, args) => {
      if (outcome.type !== "success") return;

      editDrafts.cancel(postTitleEditKey(args.postId));
      editDrafts.cancel(postContentEditKey(args.postId));
    },
  }));

  const handleDelete = () => {
    if (deletePost.isPendingFor(postId)) return;

    void deletePost.mutate({ postId, teamSlug });
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content escapeKeydownBehavior={deletePost.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the conversation and remove all
        data associated with it. This includes all replies, reactions, and other data. We cannot
        recover this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deletePost.isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-foreground hover:bg-destructive/90"
        disabled={deletePost.isPending}
        onclick={handleDelete}
      >
        {#if deletePost.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          Deleting…
        {:else}
          Delete conversation
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
