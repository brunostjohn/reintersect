<script lang="ts">
  import type { PartByType } from "$lib/components/agents/parts/types";
  import { Array } from "effect";
  import {
    getMultiExecuteActivity,
    getMultiExecuteToolSlugs,
  } from "$lib/components/agents/parts/activity";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";

  interface Props {
    part: PartByType<"tool-COMPOSIO_MULTI_EXECUTE_TOOL">;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const toolSlugs = $derived(getMultiExecuteToolSlugs(part));
  const toolProviders = useToolProviders(() => Array.dedupe(toolSlugs));
  const activity = $derived(
    getMultiExecuteActivity({
      state: part.state,
      totalCalls: toolSlugs.length,
      providers: toolProviders.providers,
      metadataReady: toolProviders.ready,
    }),
  );
</script>

<PartActivity {activity} {shimmer} />
