<script lang="ts">
  import { AlertDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { commentEditKey, editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open?: boolean;
    replyId: string;
  }

  let { open = $bindable(false), replyId }: Props = $props();

  const z = useZero();

  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.comment.delete({
        id: replyId,
      }),
    );

    const result = await client;
    if (result.type === "success") editDrafts.cancel(commentEditKey(replyId));
    open = false;
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the reply and remove all data
        associated with it. This includes all replies, and other data. We cannot recover this data
        once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={handleDelete}
        >Delete my reply</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
