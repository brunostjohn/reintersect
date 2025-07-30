<script lang="ts">
  import { cn } from "@reintersect/ui";
  import type { Notification } from "./NotificationsList.svelte";

  interface Props {
    notification: Notification;
  }

  const { notification }: Props = $props();
</script>

{#snippet contents()}
  <div class={cn("flex items-center gap-3 align-middle", { "opacity-50": notification.isRead })}>
    <img src={notification.avatar} alt={"abcd"} class="size-12 rounded-full" />
    <div>
      <div class="flex items-center gap-1 align-middle">
        <p class="text-lg font-semibold">{notification.subject}</p>
      </div>
      <div class="flex items-center gap-2 align-middle">
        <p class="text-muted-foreground text-sm">
          {notification.body}
        </p>
      </div>
    </div>
  </div>
{/snippet}

{#if notification.redirect}
  <a
    class="contents"
    href={notification.redirect?.url}
    target={notification.redirect?.target ?? "_self"}
    onclick={() => notification.read()}
  >
    {@render contents()}
  </a>
{:else}
  {@render contents()}
{/if}
