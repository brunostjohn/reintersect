<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { Tooltip } from "@reintersect/ui";
  import { useCommentSubscription } from "$lib/hooks";

  interface Props {
    commentId: string;
    live?: boolean;
  }

  const { commentId, live = true }: Props = $props();

  const subscription = useCommentSubscription(() => ({ commentId }));

  const actionLabel = $derived(
    subscription.isSubscribed ? "Unsubscribe from this thread" : "Subscribe to this thread",
  );

  const handleToggleSubscription = async () => {
    const { client } = subscription.toggle();
    await client;
  };
</script>

{#snippet glyph()}
  {#if subscription.isSubscribed}
    <Bell class="size-3" />
  {:else}
    <BellOff class="size-3" />
  {/if}
{/snippet}

{#if subscription.hasBeenSubscribed && !live}
  <span
    aria-hidden="true"
    class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground"
  >
    {@render glyph()}
  </span>
{:else if subscription.hasBeenSubscribed}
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
          {@render glyph()}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal to={document.body}>
      <Tooltip.Content><p>{actionLabel}</p></Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/if}
