<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Tooltip } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory, testIdProps } from "$lib/utils";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const auth = useAuthContext();

  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));

  const subscribed = $derived(teamMemberQuery.current?.subscribed);

  const Icon = $derived(subscribed ? Bell : BellOff);
  const ariaLabel = $derived(subscribed ? "Unsubscribe from circle" : "Subscribe to circle");
  const z = useZero();
  let isPending = $state(false);
  const handleClick = async () => {
    const { client, server } = subscribed
      ? z.mutate(
          mutators.teamMember.unsubscribe({
            teamSlug,
            memberId: auth.memberId,
          }),
        )
      : z.mutate(
          mutators.teamMember.subscribe({
            teamSlug,
            memberId: auth.memberId,
          }),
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
        aria-label={ariaLabel}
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
        You're subscribed to this circle.
      {:else}
        You're not subscribed to this circle.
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
