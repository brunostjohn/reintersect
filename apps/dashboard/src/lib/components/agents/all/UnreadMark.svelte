<script lang="ts">
  import type { useConversationReadState } from "$lib/components/agents/hooks";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    readState: ReturnType<typeof useConversationReadState>;
    agentInitiated: boolean;
    class?: string;
  }

  const { readState, agentInitiated, class: className }: Props = $props();

  const fromTeammate = $derived(!agentInitiated && readState.unreadVariant === "other");
  const label = $derived.by(() => {
    if (fromTeammate) return m.agents_unread_from_teammate();
    if (agentInitiated) return m.agents_unread_self_started();

    return m.agents_unread_response();
  });
</script>

{#if readState.hasUnread}
  <span class={cn("inline-flex h-5 items-center justify-center align-top", className)}>
    <span
      class={cn(
        "size-1.5 rounded-full",
        fromTeammate
          ? "ring-[1.5px] ring-foreground/80 ring-inset"
          : "bg-brand-600 dark:bg-brand-300",
      )}
    ></span>
    <span class="sr-only">{label}</span>
  </span>
{/if}
