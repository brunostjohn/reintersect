<script lang="ts">
  import type { useConversationReadState } from "$lib/components/agents/hooks";

  interface Props {
    readState: ReturnType<typeof useConversationReadState>;
    selfClass: string;
  }

  const { readState, selfClass }: Props = $props();
</script>

{#if readState.unreadVariant === "other"}
  <span class="size-2 rounded-full bg-white ring-1 ring-foreground/30 dark:ring-white/40">
    <span class="sr-only">Unread response from a teammate</span>
  </span>
{:else}
  <span class={selfClass}>
    <span class="sr-only">Unread response</span>
  </span>
{/if}
