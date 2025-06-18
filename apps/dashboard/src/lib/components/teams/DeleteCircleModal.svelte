<script lang="ts">
  import { AlertDialog, Button, buttonVariants } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import type { EditModalChildProps } from "./editModalTypes";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { dev } from "$app/environment";
  import { goto } from "$app/navigation";

  const { name, slug, onSuccess }: EditModalChildProps & { onSuccess: () => void } = $props();

  let open = $state(false);

  const utils = eden.getUtils();
  const deleteCircleMutation = eden
    .team(reactiveQueryArgs(() => ({ slug })))
    .delete.createMutation({
      onSuccess: async () => {
        utils.team.get.cancel();
        utils.team.get.invalidate(undefined);
        utils.team.get.setData(undefined, (data) => data?.filter((team) => team.slug !== slug));
        utils.team.get.refetch(undefined);
        open = false;
        onSuccess();
        toast.success("Circle deleted");
        try {
          await goto("/");
        } catch (e) {
          if (dev) console.error("Failed to navigate to home", e);
        }
      },
      onError: (e) => {
        toast.error("Failed to delete circle", {
          description: dev ? e.message : undefined,
        });
      },
    });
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
      <AlertDialog.Cancel disabled={$deleteCircleMutation.isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={$deleteCircleMutation.isPending}
        onclick={() =>
          $deleteCircleMutation.mutateAsync(slug, {
            success: true,
            onSuccess: async () => {
              utils.team.get.cancel();
              utils.team.get.invalidate(undefined);
              utils.team.get.setData(undefined, (data) =>
                data?.filter((team) => team.slug !== slug)
              );
              utils.team.get.refetch(undefined);
              open = false;
              onSuccess();
              toast.success("Circle deleted");
              try {
                await goto("/");
              } catch (e) {
                if (dev) console.error("Failed to navigate to home", e);
              }
            },
            onError: (e) => {
              toast.error("Failed to delete circle", {
                description: dev ? e.message : undefined,
              });
            },
          })}
      >
        {#if $deleteCircleMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" /> Please wait...
        {:else}
          Delete {name}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
