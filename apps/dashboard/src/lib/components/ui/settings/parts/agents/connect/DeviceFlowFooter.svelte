<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    isWaiting: boolean;
    isChecking: boolean;
    countdown: string;
    onUseLinkInstead: () => void;
  }

  const { isWaiting, isChecking, countdown, onUseLinkInstead }: Props = $props();
</script>
<div class="flex items-center justify-between gap-3 border-t pt-3">
  <p class="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
    {#if isWaiting}
      <span class="flex size-3.5 shrink-0 items-center justify-center" aria-hidden="true">
        {#if isChecking}
          <LoaderCircle class="size-3.5 animate-spin" />
        {:else}
          <span class="size-1.5 rounded-full bg-brand-600 motion-safe:animate-pulse"></span>
        {/if}
      </span>
      <span class="truncate">
        {m.settings_agents_connect_waiting_expires_in()} <span role="timer">{countdown}</span>
      </span>
    {:else}
      <span class="truncate"
        >{m.settings_agents_connect_expires_in()} <span role="timer">{countdown}</span></span
      >
    {/if}
  </p>
  <Button
    variant="link"
    size="sm"
    class="h-9 shrink-0 px-2 text-[13px] text-muted-foreground hover:text-foreground"
    onclick={onUseLinkInstead}
  >
    {m.settings_agents_connect_use_link_instead()}
  </Button>
</div>
