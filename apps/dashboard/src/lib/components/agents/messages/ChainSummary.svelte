<script lang="ts">
  import type { WorkingLine } from "$lib/components/agents/workingLines";
  import type { ChainFacts } from "./chainSummary";
  import { getToolUsage } from "$lib/components/agents/parts/activity";
  import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import { getChainSummary, mergeToolUsage } from "./chainSummary";

  interface Props {
    facts: ChainFacts;
    line: WorkingLine;
    toolSlugs: string[];
    connectedSlugs: string[];
  }

  const { facts, line, toolSlugs, connectedSlugs }: Props = $props();

  const toolProviders = useToolProviders(() => toolSlugs);
  const connectedToolkits = useToolkitNames(() => connectedSlugs);
  const usage = $derived(getToolUsage(toolProviders.entries));
</script>

{getChainSummary(
  mergeToolUsage(facts, {
    usedApps: usage.connectedAppProviders.map(({ name }) => name),
    totalCalls: usage.connectedAppCalls,
    webSearchCalls: usage.webSearchCalls,
    connectedApps: connectedToolkits.connectedNames,
  }),
  line,
)}
