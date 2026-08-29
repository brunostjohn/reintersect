<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    conversationId: string;
    open: boolean;
    onDeleted?: () => void;
  }

  let { conversationId, open = $bindable(), onDeleted }: Props = $props();

  const deleteConversation = useZeroMutation(() => ({
    errorMessage: "Failed to delete conversation",
    mutator: mutators.ai.deleteConversation,
    onSuccess: () => {
      open = false;
      onDeleted?.();
    },
  }));
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Delete conversation</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        Are you sure you want to delete this conversation? This action cannot be undone.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={deleteConversation.isPending}>
        Cancel
      </ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={deleteConversation.isPending}
        onclick={() => void deleteConversation.mutate({ id: conversationId })}
      >
        {#if deleteConversation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Deleting...
        {:else}
          Delete
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
