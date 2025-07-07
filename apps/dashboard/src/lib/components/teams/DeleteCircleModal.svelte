<script lang="ts">
  import { AlertDialog, Button, buttonVariants } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import type { EditModalChildProps } from "./editModalTypes";
  import { eden, queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { dev } from "$app/environment";
  import { goto } from "$app/navigation";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";

  const { name, slug, onSuccess }: EditModalChildProps & { onSuccess: () => void } = $props();

  let open = $state(false);

  const queryClient = useQueryClient();
  const options = $derived(queries.team({ slug }).delete.mutationOptions());
  const deleteCircleMutation = createMutation(reactiveQueryArgs(() => options));

  const mutateEffect = (slug: string) =>
    Effect.tryPromise(() => $deleteCircleMutation.mutateAsync(slug)).pipe((e) =>
      Effect.match(e, {
        onSuccess: async () => {
          await queryClient.cancelQueries({
            queryKey: queries.team({ slug }).get.queryOptions().queryKey,
          });
          await queryClient.invalidateQueries({
            queryKey: queries.team({ slug }).get.queryOptions().queryKey,
          });
          queryClient.setQueryData<InferOutput["team"]["get"]>(
            queries.team({ slug }).get.queryOptions().queryKey,
            (data) => data?.filter((team) => team.slug !== slug)
          );
          await queryClient.refetchQueries({
            queryKey: queries.team({ slug }).get.queryOptions().queryKey,
          });
          open = false;
          onSuccess();
          toast.success("Circle deleted");
          try {
            await goto("/");
          } catch (e) {
            if (dev) console.error("Failed to navigate to home", e);
          }
        },
        onFailure: (e) => {
          toast.error("Failed to delete circle", {
            description: dev ? e.message : undefined,
          });
        },
      })
    );

  const mutate = (slug: string) => Effect.runPromiseExit(mutateEffect(slug));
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
        onclick={() => mutate(slug)}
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
