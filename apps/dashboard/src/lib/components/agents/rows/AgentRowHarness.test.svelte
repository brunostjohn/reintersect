<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { AgentEventRow, FooterLayout } from "$lib/components/agents/model";
  import type { TurnHover } from "$lib/components/agents/turns";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { agentEventKey } from "$lib/components/agents/model";
  import AgentRow from "./AgentRow.svelte";

  interface Props {
    core: ConversationCore;
    rows: readonly AgentEventRow[];
    footerLayouts?: ReadonlyMap<string, FooterLayout>;
    hover?: TurnHover;
  }

  const { core, rows, footerLayouts = new Map(), hover }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    {#each rows as event, index (agentEventKey(event))}
      <AgentRow
        {core}
        {event}
        nextEvent={rows[index + 1]}
        controller={undefined}
        permalinkID={null}
        nowMs={0}
        {footerLayouts}
        {hover}
      />
    {/each}
  </Tooltip.Provider>
</QueryClientProvider>
