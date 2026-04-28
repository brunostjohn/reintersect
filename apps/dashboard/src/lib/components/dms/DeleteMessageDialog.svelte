<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators } from "@reintersect/backend/zero";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    messageId: string;
    open?: boolean;
  }

  let { messageId, open = $bindable(false) }: Props = $props();

  const z = useZero();

  let isPending = $state(false);

  const mutate = async () => {
    isPending = true;
    try {
      const { client, server } = z.mutate(
        mutators.message.delete({
          id: messageId,
        }),
      );

      try {
        await client;
      } catch (e) {
        standardErrorHandlerFactory("Failed to delete message")(e);
      }

      server.catch(standardErrorHandlerFactory("Failed to delete message"));

      open = false;
    } finally {
      isPending = false;
    }
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete message</AlertDialog.Title>
      <AlertDialog.Description>
        Are you sure you want to delete this message? This action cannot be undone.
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
          Deleting...
        {:else}
          Delete
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
