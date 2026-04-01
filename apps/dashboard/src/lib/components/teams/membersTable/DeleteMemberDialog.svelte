<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators } from "@reintersect/backend/zero";
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    id: string;
    slug: string;
    open?: boolean;
    onSuccess?: () => void;
  }

  let { id, slug, open = $bindable(false), onSuccess }: Props = $props();

  let openDeleteDialog = $state(false);
  let isDeleting = $state(false);

  const z = useZero();

  const handleDeleteMember = async () => {
    if (isDeleting) return;

    isDeleting = true;

    const { client, server } = z.mutate(
      mutators.teamMember.remove({
        teamSlug: slug,
        memberId: id,
      }),
    );

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to remove member", error);
    } finally {
      isDeleting = false;
    }

    server.catch(standardErrorHandlerFactory("Failed to remove member"));
    openDeleteDialog = false;
    onSuccess?.();
  };
</script>

<AlertDialog.Root bind:open={openDeleteDialog}>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Dropdown.Item {...props} closeOnSelect={!open} class="text-red-400"
        >Remove member</Dropdown.Item
      >
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description class="mb-2">
        This action cannot be undone. This will permanently remove this user from your circle. They
        can only be added back if you re-invite them.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (open = false)} disabled={isDeleting}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isDeleting}
        onclick={handleDeleteMember}
      >
        {#if isDeleting}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          Please wait...
        {:else}
          Continue
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
