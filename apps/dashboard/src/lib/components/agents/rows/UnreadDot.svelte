<script lang="ts">
  import type { useConversationReadState } from "$lib/components/agents/hooks";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    readState: ReturnType<typeof useConversationReadState>;
    selfClass: string;
    accent?: boolean;
  }

  const { readState, selfClass, accent = false }: Props = $props();
</script>

{#if !accent && readState.unreadVariant === "other"}
  <span class="size-2 rounded-full bg-white ring-1 ring-foreground/30 dark:ring-white/40">
    <span class="sr-only">{m.agents_unread_from_teammate()}</span>
  </span>
{:else}
  <span class={selfClass}>
    <span class="sr-only"
      >{accent ? m.agents_unread_self_started() : m.agents_unread_response()}</span
    >
  </span>
{/if}
