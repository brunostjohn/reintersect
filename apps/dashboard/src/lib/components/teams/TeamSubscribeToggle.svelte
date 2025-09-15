<script lang="ts">
  import { Button, Tooltip } from "@reintersect/ui";
  import { Bell, BellOff, LoaderCircle } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import { useZeroQuery, useZero } from "$lib/components/zero";
  import { meTeamMember } from "@reintersect/backend/zeroSchema";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const session = useSession();
  const teamMemberQuery = useZeroQuery(() =>
    meTeamMember({ memberId: $session.data?.member?.id }, teamSlug)
  );

  const subscribed = $derived(teamMemberQuery.current?.subscribed);

  const Icon = $derived(subscribed ? Bell : BellOff);
  const z = useZero();
  let isPending = $state(false);
  const handleClick = async () => {
    const { client, server } = subscribed
      ? z.current.mutate.teamMember.unsubscribe({
          teamSlug,
          memberId: $session.data?.member?.id,
        })
      : z.current.mutate.teamMember.subscribe({
          teamSlug,
          memberId: $session.data?.member?.id,
        });

    try {
      isPending = true;
      await client;
    } catch (error) {
      standardErrorHandler("Failed to subscribe to team", error);
    } finally {
      isPending = false;
    }

    server.catch(standardErrorHandlerFactory("Failed to subscribe to team"));
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        disabled={teamMemberQuery.isFetching || isPending}
        onclick={handleClick}
      >
        {#if teamMemberQuery.isFetching || isPending}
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
