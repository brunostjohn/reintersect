<script lang="ts">
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation } from "@tanstack/svelte-query";
  import { eden, edenMutate } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";

  interface Props {
    id: string;
    open?: boolean;
    onSuccess?: () => void;
  }

  let { id, open = $bindable(false), onSuccess }: Props = $props();

  const utils = eden.getUtils();

  let openDeleteDialog = $state(false);

  const deleteMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationFn: async (id: string) => {
        const { data, error } = await edenMutate.member({ id }).delete({ id });
        if (error) throw error;
        return data;
      },
      onSuccess: async () => {
        await utils.workspace.members.get.invalidate();
        await utils.workspace.members.get.refetch();
        toast.success("Member removed");
        openDeleteDialog = false;
        onSuccess?.();
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to remove member.", {
          description: "Please try again later.",
        });
      },
    }))
  );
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
        They can only be added back if you re-invite them.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (open = false)} disabled={$deleteMutation.isPending}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={$deleteMutation.isPending}
        onclick={() => $deleteMutation.mutateAsync(id)}
      >
        {#if $deleteMutation.isPending}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          Please wait...
        {:else}
          Continue
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
