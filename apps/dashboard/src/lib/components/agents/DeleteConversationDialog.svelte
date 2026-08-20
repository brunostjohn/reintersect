<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler } from "$lib/utils";

  interface Props {
    conversationId: string;
    open?: boolean;
    onDeleted?: () => void;
  }

  let { conversationId, open = $bindable(false), onDeleted }: Props = $props();

  const z = useZero();

  let isPending = $state(false);

  const mutate = async () => {
    isPending = true;

    const { client, server } = z.mutate(mutators.ai.deleteConversation({ id: conversationId }));
    const optimistic = await client.catch((error: unknown) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") {
      isPending = false;
      standardErrorHandler("Failed to delete conversation", optimistic.error);
      return;
    }

    const authoritative = await server.catch((error: unknown) => ({
      type: "error" as const,
      error,
    }));

    if (authoritative.type === "error") {
      isPending = false;
      standardErrorHandler("Failed to delete conversation", authoritative.error);
      return;
    }

    open = false;
    onDeleted?.();
  };
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content onClosed={() => (isPending = false)}>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Delete conversation</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        Are you sure you want to delete this conversation? This action cannot be undone.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={isPending}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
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
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
