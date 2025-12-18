<script lang="ts">
  import { Button, Tooltip } from "@reintersect/ui";
  import { Bell, BellOff, LoaderCircle } from "@reintersect/ui/icons";
  import { useZeroQuery, useZero } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";
  import { useAuthContext } from "../AuthGuard.svelte";
  import { mutators } from "@reintersect/backend/zeroSchema";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const auth = useAuthContext();

  const teamMemberQuery = useZeroQuery((ctx) =>
    queries.circles.meMember({ memberId: ctx.memberId, teamSlug })
  );

  const subscribed = $derived(teamMemberQuery.current?.subscribed);

  const Icon = $derived(subscribed ? Bell : BellOff);
  const z = useZero();
  let isPending = $state(false);
  const handleClick = async () => {
    const { client, server } = subscribed
      ? z.mutate(
          mutators.teamMember.unsubscribe({
            teamSlug,
            memberId: auth.memberId,
          })
        )
      : z.mutate(
          mutators.teamMember.subscribe({
            teamSlug,
            memberId: auth.memberId,
          })
        );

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
        disabled={!teamMemberQuery.current || isPending}
        onclick={handleClick}
      >
        {#if !teamMemberQuery.current || isPending}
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
