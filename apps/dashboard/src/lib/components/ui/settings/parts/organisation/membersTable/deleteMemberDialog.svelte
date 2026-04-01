<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators } from "@reintersect/backend/zero";
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    id: string;
    open?: boolean;
    onSuccess?: () => void;
  }

  let { id, open = $bindable(false), onSuccess }: Props = $props();

  let openDeleteDialog = $state(false);

  const z = useZero();
  let isMutating = $state(false);
  const mutate = async () => {
    const { client, server } = z.mutate(
      mutators.org.removeMember({
        memberId: id,
      }),
    );

    isMutating = true;

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to remove member", error);
    } finally {
      openDeleteDialog = false;
      onSuccess?.();
      isMutating = false;
    }

    server.catch(standardErrorHandlerFactory("Failed to remove member"));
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
      <AlertDialog.Description>
        This action cannot be undone. This will permanently remove this user from your workspace.
        The subscription will be updated to reflect the smaller number of workspace members. They
        can only be added back if you re-invite them.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (open = false)} disabled={isMutating}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isMutating}
        onclick={() => mutate()}
      >
        {#if isMutating}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          Please wait...
        {:else}
          Continue
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
