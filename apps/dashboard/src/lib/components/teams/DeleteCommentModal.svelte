<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash";
  import { mutators } from "@reintersect/backend/zero";
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { tick } from "svelte";
  import { toast } from "svelte-sonner";
  import { useZero } from "$lib/components/zero";
  import { dev } from "$lib/utils";

  interface Props {
    commentId: string;
    // this isn't actually called when the mutation succeeds, but it is called when the mutation is
    // settled, so it's gonna need a rename
    onSuccess: () => void;
  }

  const { commentId, onSuccess }: Props = $props();

  let open = $state(false);

  const z = useZero();

  let isPending = $state(false);

  const mutate = async () => {
    isPending = true;
    const { client, server } = z.mutate(
      mutators.comment.delete({
        id: commentId,
      }),
    );

    await client;

    server.catch((e) =>
      toast.error("Failed to delete comment", {
        description: dev ? JSON.stringify(e) : undefined,
      }),
    );

    open = false;
    // we need to find a way to await the animations
    await tick();
    await tick();
    await tick();
    await tick();
    onSuccess();
    isPending = false;
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Dropdown.Item {...props} closeOnSelect={false} class="text-red-500">
        <Trash class="mr-2 size-4" />
        <span>Delete</span>
      </Dropdown.Item>
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the comment and remove all data
        associated with it. This includes all replies, and other data. We cannot recover this data
        once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isPending}
        onclick={mutate}
      >
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Delete Comment
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
