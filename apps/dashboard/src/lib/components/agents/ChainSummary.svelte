<script lang="ts">
  import type { ChainFacts } from "$lib/components/agents/chainSummary";
  import type { WorkingLine } from "$lib/components/agents/workingLines";
  import { getChainSummary } from "$lib/components/agents/chainSummary";
  import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";

  interface Props {
    facts: ChainFacts;
    line: WorkingLine;
    toolSlugs: string[];
    connectedSlugs: string[];
  }

  const { facts, line, toolSlugs, connectedSlugs }: Props = $props();

  const toolProviders = useToolProviders(() => toolSlugs);
  const connectedToolkits = useToolkitNames(() => connectedSlugs);
</script>

{getChainSummary(
  {
    ...facts,
    usedApps: toolProviders.providers.map(({ name }) => name),
    connectedApps: connectedToolkits.names,
  },
  line,
)}
