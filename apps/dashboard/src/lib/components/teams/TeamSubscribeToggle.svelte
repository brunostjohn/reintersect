<script lang="ts">
  import { Button, Tooltip } from "@reintersect/ui";
  import { Bell, BellOff, LoaderCircle } from "@reintersect/ui/icons";
  import { queries } from "$lib/backendClient";
  import { createMutation } from "@tanstack/svelte-query";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { useZeroQuery } from "$lib/components/zero";
  import { meTeamMember } from "@reintersect/backend/zeroSchema";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const session = useSession();
  const teamMemberQuery = useZeroQuery(() =>
    meTeamMember({ memberId: $session.data?.member?.id }, teamSlug)
  );

  const subscribed = $derived(teamMemberQuery.current?.subscribed);

  const subscribeMutationOptions = $derived(
    queries.team({ slug: teamSlug }).subscription.post.mutationOptions()
  );
  const subscribeMutation = createMutation(reactiveQueryArgs(() => subscribeMutationOptions));

  const unsubscribeMutationOptions = $derived(
    queries.team({ slug: teamSlug }).subscription.delete.mutationOptions()
  );
  const unsubscribeMutation = createMutation(reactiveQueryArgs(() => unsubscribeMutationOptions));

  const Icon = $derived(subscribed ? Bell : BellOff);

  const handleClick = async () => {
    if (subscribed) {
      await $unsubscribeMutation.mutateAsync();
    } else {
      await $subscribeMutation.mutateAsync();
    }
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        disabled={teamMemberQuery.isFetching ||
          $unsubscribeMutation.isPending ||
          $subscribeMutation.isPending}
        onclick={handleClick}
      >
        {#if teamMemberQuery.isFetching || $unsubscribeMutation.isPending || $subscribeMutation.isPending}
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
