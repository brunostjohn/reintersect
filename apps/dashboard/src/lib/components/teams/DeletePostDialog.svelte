<script lang="ts">
  import { AlertDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useRowSync, useZero } from "$lib/components/zero";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open?: boolean;
    postId: string;
    teamSlug: string;
    redirectToCircleAfterDelete?: boolean;
  }

  let {
    open = $bindable(false),
    postId,
    teamSlug,
    redirectToCircleAfterDelete = false,
  }: Props = $props();

  const z = useZero();
  const rowSync = useRowSync();

  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.post.delete({
        postId,
        teamSlug,
      }),
    );

    await client;

    editDrafts.cancel(postTitleEditKey(postId));
    editDrafts.cancel(postContentEditKey(postId));
    rowSync?.remove([postId]);
    open = false;

    if (redirectToCircleAfterDelete) {
      await goto(resolve(`/circles/${teamSlug}`));
    }
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the conversation and remove all
        data associated with it. This includes all replies, reactions, and other data. We cannot
        recover this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-foreground hover:bg-destructive/90"
        onclick={handleDelete}
        >Delete conversation</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
