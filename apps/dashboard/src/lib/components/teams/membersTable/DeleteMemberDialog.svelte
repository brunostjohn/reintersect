<script lang="ts">
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { edenRaw, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";

  interface Props {
    id: string;
    slug: string;
    teamMemberId: string;
    open?: boolean;
    limit: number;
    page: number;
    onSuccess?: () => void;
  }

  let { slug, teamMemberId, open = $bindable(false), limit, page, onSuccess }: Props = $props();

  let openDeleteDialog = $state(false);

  const queryClient = useQueryClient();

  const deleteMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationFn: async (teamMemberId: string) => {
        const { data, error } = await edenRaw
          .team({ slug })
          .members({ teamMemberId })
          .delete(
            {},
            {
              headers: {
                transformed: true,
              },
            }
          );
        if (error) throw error;
        return data;
      },
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: queries.team({ slug }).members.get.queryOptions({
            query: { page, limit },
          }).queryKey,
        });
        await queryClient.refetchQueries({
          queryKey: queries.team({ slug }).members.get.queryOptions({
            query: { page, limit },
          }).queryKey,
        });
        await queryClient.invalidateQueries({
          queryKey: queries.team({ slug }).get.queryOptions().queryKey,
        });
        await queryClient.refetchQueries({
          queryKey: queries.team({ slug }).get.queryOptions().queryKey,
        });
        toast.success("Member removed");
        openDeleteDialog = false;
        onSuccess?.();
      },
      onError: () => {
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
      <AlertDialog.Description class="mb-2">
        This action cannot be undone. This will permanently remove this user from your circle. They
        can only be added back if you re-invite them.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (open = false)} disabled={$deleteMutation.isPending}>
        Cancel
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={$deleteMutation.isPending}
        onclick={() => $deleteMutation.mutateAsync(teamMemberId)}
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
