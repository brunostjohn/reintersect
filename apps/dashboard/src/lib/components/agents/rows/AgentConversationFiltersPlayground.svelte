<script lang="ts">
  import type { AgentConversationFilter } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AgentConversationFilters from "./AgentConversationFilters.svelte";

  type StoryScenario = "loading" | "error" | "empty" | "populated";

  interface Props {
    scenario?: StoryScenario;
    filter?: AgentConversationFilter | null;
  }

  const { scenario = "populated", filter: initialFilter = null }: Props = $props();

  const COUNTS: Partial<Record<AgentConversationFilter, number>> = {
    running: 2,
    failed: 1,
    sharedWithMe: 14,
    sharedByMe: 120,
  };

  let filter = $state(untrack(() => initialFilter));

  const countedRows = (args: unknown) => {
    const key = (args as { filter?: AgentConversationFilter } | undefined)?.filter;
    const count = key === undefined ? 0 : (COUNTS[key] ?? 0);

    return Array.from({ length: count }, (_, index) => ({ id: `${key}-${index}` }));
  };

  setStoryZero((_queryName, args) => {
    if (scenario === "loading") return { current: undefined, details: UNKNOWN };
    if (scenario === "error") return { current: undefined, details: ERRORED };
    if (scenario === "empty") return { current: [], details: COMPLETE };

    return { current: countedRows(args), details: COMPLETE };
  });
</script>

<div class="bg-background p-4 text-foreground">
  <AgentConversationFilters bind:filter />
</div>
