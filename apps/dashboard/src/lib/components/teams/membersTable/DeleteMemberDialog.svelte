<script lang="ts">
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { useZero } from "$lib/components/zero";
  import { dev } from "$app/environment";

  interface Props {
    id: string;
    slug: string;
    open?: boolean;
    limit: number;
    page: number;
    onSuccess?: () => void;
  }

  let { id, slug, open = $bindable(false), limit, page, onSuccess }: Props = $props();

  let openDeleteDialog = $state(false);
  let isDeleting = $state(false);

  const z = useZero();

  const handleDeleteMember = async () => {
    if (isDeleting) return;

    isDeleting = true;
    try {
      let memberRemove = z.current.mutate.teamMember.remove({
        teamSlug: slug,
        memberId: id,
      });

      await memberRemove.client;
      await memberRemove.server;

      toast.success("Member removed");
      openDeleteDialog = false;
      onSuccess?.();
    } catch (error) {
      if (dev) {
        console.error("Failed to remove member:", error);
      }
      toast.error("Failed to remove member.", {
        description: "Please try again later.",
      });
    } finally {
      isDeleting = false;
    }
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
