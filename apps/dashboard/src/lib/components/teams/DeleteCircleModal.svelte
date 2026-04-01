<script lang="ts">
  import type { EditModalChildProps } from "$lib/components/teams/editModalTypes";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators } from "@reintersect/backend/zero";
  import { AlertDialog, Button, buttonVariants } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  const { name, slug, onSuccess }: EditModalChildProps & { onSuccess: () => void } = $props();

  let open = $state(false);
  let isPending = $state(false);

  const z = useZero();

  const deleteCircle = async () => {
    isPending = true;

    const { client, server } = z.mutate(
      mutators.team.delete({
        slug,
      }),
    );

    try {
      await client;
    } catch (e) {
      standardErrorHandler("Failed to delete circle", e);
    }

    open = false;
    server.catch(standardErrorHandlerFactory("Failed to delete circle"));
    onSuccess();
    isPending = false;
    await goto(resolve("/"));
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="destructive">Delete Circle</Button>
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the circle and remove all data
        associated with it. This includes all posts, comments, and other data. We cannot recover
        this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isPending}
        onclick={() => deleteCircle()}
      >
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Delete {name}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
