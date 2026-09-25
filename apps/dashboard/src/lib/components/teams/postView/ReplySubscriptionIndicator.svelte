<script lang="ts">
  import BellOff from "@lucide/svelte/icons/bell-off";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import { useThreadNotificationMute } from "$lib/hooks";

  interface Props {
    commentId: string;
    live: boolean;
  }

  const { commentId, live }: Props = $props();

  const notificationMute = useThreadNotificationMute(() => ({ rootReplyId: commentId }));

  const actionLabel = m.circles_reply_unmute_thread();
</script>

{#if notificationMute.isMuted && !live}
  <span
    aria-hidden="true"
    class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground"
  >
    <BellOff class="size-3" />
  </span>
{:else if notificationMute.isMuted}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props: _triggerProps })}
        <button
          {..._triggerProps}
          type="button"
          aria-label={actionLabel}
          disabled={!notificationMute.isReady || notificationMute.isPending}
          class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => void notificationMute.setMuted(false)}
        >
          <BellOff class="size-3" />
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal to={document.body}>
      <Tooltip.Content><p>{actionLabel}</p></Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/if}
