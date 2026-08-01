<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { Button, Tooltip } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const teamMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug }));

  const subscribed = $derived(teamMemberQuery.current?.subscribed);
  const actionLabel = $derived(
    subscribed
      ? "Turn off notifications for new posts in this circle"
      : "Turn on notifications for new posts in this circle",
  );
  const z = useZero();
  let isPending = $state(false);

  const toggleSubscription = async () => {
    const { client, server } = subscribed
      ? z.mutate(mutators.teamMember.unsubscribe({ teamSlug }))
      : z.mutate(mutators.teamMember.subscribe({ teamSlug }));

    try {
      isPending = true;
      await client;
    } catch (error) {
      standardErrorHandler("Failed to update circle notifications", error);
    } finally {
      isPending = false;
    }

    server.catch(standardErrorHandlerFactory("Failed to update circle notifications"));
  };
</script>

<Tooltip.Root delayDuration={300}>
  <Tooltip.Trigger>
    {#snippet child({ props: _triggerProps })}
      <Button
        {..._triggerProps}
        variant="ghost"
        class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
        disabled={!teamMemberQuery.current || isPending}
        aria-label={actionLabel}
        onclick={toggleSubscription}
      >
        {#if subscribed}
          <Bell class="size-[15px]" />
        {:else}
          <BellOff class="size-[15px]" />
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content><p>{actionLabel}</p></Tooltip.Content>
</Tooltip.Root>
