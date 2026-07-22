<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { Tooltip } from "@reintersect/ui";
  import { usePostSubscription } from "$lib/hooks";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const subscription = usePostSubscription(() => ({ postId }));

  const actionLabel = $derived(
    subscription.isSubscribed
      ? "Unsubscribe from this conversation"
      : "Subscribe to this conversation",
  );

  const handleToggleSubscription = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    const { client } = subscription.toggle();
    await client;
  };
</script>

{#if subscription.hasBeenSubscribed}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props: _triggerProps })}
        <button
          {..._triggerProps}
          type="button"
          aria-label={actionLabel}
          class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={handleToggleSubscription}
        >
          {#if subscription.isSubscribed}
            <Bell class="size-4" />
          {:else}
            <BellOff class="size-4" />
          {/if}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal to={document.body}>
      <Tooltip.Content><p>{actionLabel}</p></Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/if}
