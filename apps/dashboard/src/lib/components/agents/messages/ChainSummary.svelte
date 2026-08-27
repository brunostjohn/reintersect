<script lang="ts">
  import type { WorkingLine } from "$lib/components/agents/workingLines";
  import type { ChainFacts } from "./chainSummary";
  import { useToolkitNames } from "$lib/components/agents/parts/useToolkitNames.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import { getChainSummary } from "./chainSummary";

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
