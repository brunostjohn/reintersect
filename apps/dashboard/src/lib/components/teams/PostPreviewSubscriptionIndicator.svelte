<script lang="ts">
  import type { PostNotificationPreference } from "@reintersect/zero/mutations";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import { usePostNotificationPreference } from "$lib/hooks";

  interface Props {
    postId: string;
    subscriber: {
      notificationPreference: PostNotificationPreference;
    } | null;
    live?: boolean;
  }

  const { postId, subscriber, live = true }: Props = $props();

  const notificationPreference = usePostNotificationPreference(() => ({ postId, subscriber }));

  const actionLabel = $derived(
    notificationPreference.isReceivingNotifications
      ? m.circles_post_notifications_turn_off()
      : m.circles_post_notifications_follow(),
  );

  const handleToggleNotifications = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    void notificationPreference.toggle();
  };
</script>

{#snippet glyph()}
  {#if notificationPreference.isFollowing}
    <Bell class="size-4" />
  {:else}
    <BellOff class="size-4" />
  {/if}
{/snippet}

{#if notificationPreference.hasExplicitPreference && !live}
  <span
    aria-hidden="true"
    class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground"
  >
    {@render glyph()}
  </span>
{:else if notificationPreference.hasExplicitPreference}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props: _triggerProps })}
        <button
          {..._triggerProps}
          type="button"
          aria-label={actionLabel}
          disabled={!notificationPreference.isReady || notificationPreference.isPending}
          class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={handleToggleNotifications}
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
