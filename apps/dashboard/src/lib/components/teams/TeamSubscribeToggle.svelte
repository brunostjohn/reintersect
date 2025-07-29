<script lang="ts">
  import { Button, Tooltip } from "@reintersect/ui";
  import { Bell, BellOff, LoaderCircle } from "@reintersect/ui/icons";
  import { queries } from "$lib/backendClient";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { toast } from "svelte-sonner";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const subscribeQueryOptions = $derived(
    queries.team({ slug: teamSlug }).subscription.get.queryOptions()
  );
  const subscribeQuery = createQuery(reactiveQueryArgs(() => subscribeQueryOptions));

  const subscribeMutationOptions = $derived(
    queries.team({ slug: teamSlug }).subscription.post.mutationOptions()
  );
  const subscribeMutation = createMutation(reactiveQueryArgs(() => subscribeMutationOptions));

  const unsubscribeMutationOptions = $derived(
    queries.team({ slug: teamSlug }).subscription.delete.mutationOptions()
  );
  const unsubscribeMutation = createMutation(reactiveQueryArgs(() => unsubscribeMutationOptions));

  const subscribed = $derived($subscribeQuery.data);
  const Icon = $derived(subscribed ? Bell : BellOff);

  const queryClient = useQueryClient();

  const handleClick = async () => {
    if (subscribed) {
      await $unsubscribeMutation.mutateAsync(
        {},
        {
          onSuccess: async () => {
            await queryClient.refetchQueries(subscribeQueryOptions);
            toast.success("You're now unsubscribed from this team.");
          },
          onError: () => {
            toast.error("Failed to unsubscribe from this team.");
          },
        }
      );
    } else {
      await $subscribeMutation.mutateAsync(
        {},
        {
          onSuccess: async () => {
            await queryClient.refetchQueries(subscribeQueryOptions);
            toast.success("You're now subscribed to this team.");
          },
          onError: () => {
            toast.error("Failed to subscribe to this team.");
          },
        }
      );
    }
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        disabled={$subscribeQuery.isLoading ||
          $unsubscribeMutation.isPending ||
          $subscribeMutation.isPending ||
          $subscribeQuery.data === undefined}
        onclick={handleClick}
      >
        {#if $subscribeQuery.isLoading || $unsubscribeMutation.isPending || $subscribeMutation.isPending || $subscribeQuery.data === undefined}
          <LoaderCircle class="animate-spin" />
        {:else}
          <Icon />
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-48">
    <p class="mb-1 text-sm font-semibold">
      {#if subscribed}
        You're subscribed to this team.
      {:else}
        You're not subscribed to this team.
      {/if}
    </p>
    <p class="text-xs">
      {#if subscribed}
        You'll be notified when there's a new post here.
      {:else}
        You won't be notified when there's a new post here.
      {/if}
    </p>
  </Tooltip.Content>
</Tooltip.Root>
