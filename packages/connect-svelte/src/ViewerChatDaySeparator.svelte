<script lang="ts">
  import { useConnectHydration } from "./connectHydration.svelte";
  import { chatDayLabel } from "./viewerChatTime";

  interface Props {
    at: string;
    inset?: boolean;
  }

  const { at, inset = true }: Props = $props();

  const hydration = useConnectHydration();

  const label = $derived(chatDayLabel({ at, now: hydration.current ? Date.now() : null }));
</script>

<div
  class="flex items-center gap-3 px-2 pb-1 pt-4"
  data-testid="connect-viewer-chat-day"
  data-inset={inset}
>
  {#if inset}
    <span class="w-8 shrink-0" aria-hidden="true"></span>
  {/if}

  <div class="flex h-5 min-w-0 flex-1 items-center gap-1.5 text-xs leading-4">
    <p class="shrink-0 font-medium text-muted-foreground">
      <time datetime={at}>{label}</time>
    </p>
    <span aria-hidden="true" class="ml-1 h-px min-w-6 flex-1 bg-border/70"></span>
  </div>
</div>
