<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import { cn } from "@reintersect/ui/utils";
  import { agentKindIcon, agentKindName } from "$lib/components/agents/composer/agentKind";

  interface Props {
    agent: ConversationType;
    collapsible?: boolean;
  }

  const { agent, collapsible = false }: Props = $props();

  const AgentIcon = $derived(agentKindIcon(agent));
  const name = $derived(agentKindName(agent));
</script>

{#if agent !== "reintersect"}
  <span
    class="flex shrink-0 items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground"
    data-agent-kind={agent}
  >
    <span aria-hidden="true" class="flex shrink-0"><AgentIcon class="size-3" /></span>
    <span class={cn("whitespace-nowrap", collapsible && "sr-only @sm:not-sr-only")}>{name}</span>
  </span>
{/if}
