<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog, Button, buttonVariants, Dropdown } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    disabled?: boolean;
    id: string;
    slug: string;
    open?: boolean;
    onSuccess?: () => void;
    triggerVariant?: "button" | "dropdown";
  }

  let {
    disabled = false,
    id,
    slug,
    open = $bindable(false),
    onSuccess,
    triggerVariant = "dropdown",
  }: Props = $props();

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
    server.catch(standardErrorHandlerFactory("Failed to remove member"));

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to remove member", error);
    }
    isDeleting = false;

    openDeleteDialog = false;
    onSuccess?.();
  };
</script>

<AlertDialog.Root bind:open={openDeleteDialog}>
  <AlertDialog.Trigger>
    {#snippet child({ props: _triggerProps })}
      {#if triggerVariant === "button"}
        <Button
          {..._triggerProps}
          variant="outline"
          {disabled}
          class="h-11 w-full border-destructive/80 bg-transparent text-destructive shadow-none hover:border-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          Remove from circle…
        </Button>
      {:else}
        <Dropdown.Item {..._triggerProps} {disabled} closeOnSelect={!open} class="text-destructive">
          Remove member
        </Dropdown.Item>
      {/if}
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
