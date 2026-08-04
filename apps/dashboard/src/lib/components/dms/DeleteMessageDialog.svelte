<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog, buttonVariants } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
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
    } catch (error) {
      isPending = false;
      throw error;
    }
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content onClosed={() => (isPending = false)}>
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
