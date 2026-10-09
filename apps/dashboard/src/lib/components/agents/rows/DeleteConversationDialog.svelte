<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";

  interface Props {
    conversationId: string;
    open: boolean;
    onDeleted?: () => void;
  }

  let { conversationId, open = $bindable(), onDeleted }: Props = $props();

  const rowSync = useRowSync();

  const deleteConversation = useZeroMutation(() => ({
    errorMessage: m.common_feedback_delete_conversation_failed(),
    mutator: mutators.ai.deleteConversation,
    onSuccess: ({ id }) => {
      rowSync?.remove([id]);
      open = false;
      onDeleted?.();
    },
  }));
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.common_actions_delete_conversation()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {m.agents_delete_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={deleteConversation.isPending}>
        {m.common_actions_cancel()}
      </ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={deleteConversation.isPending}
        onclick={() => void deleteConversation.mutate({ id: conversationId })}
      >
        {#if deleteConversation.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_deleting()}
        {:else}
          {m.common_actions_delete()}
        {/if}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
