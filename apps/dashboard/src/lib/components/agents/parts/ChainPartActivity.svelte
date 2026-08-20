<script lang="ts">
  import type { ChainPart } from "$lib/components/agents/parts/types";
  import {
    getMultiChoiceActivity,
    getReasoningActivity,
    getSearchToolsActivity,
    getWorkbenchActivity,
  } from "$lib/components/agents/parts/activity";
  import CreateConnectionActivity from "$lib/components/agents/parts/CreateConnectionActivity.svelte";
  import MultiExecuteActivity from "$lib/components/agents/parts/MultiExecuteActivity.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";

  interface Props {
    part: ChainPart;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const activity = $derived.by(() => {
    switch (part.type) {
      case "reasoning":
        return getReasoningActivity(part);
      case "tool-multiChoice":
        return getMultiChoiceActivity(part);
      case "tool-COMPOSIO_SEARCH_TOOLS":
        return getSearchToolsActivity(part);
      case "tool-COMPOSIO_REMOTE_WORKBENCH":
        return getWorkbenchActivity(part);
      default:
        return;
    }
  });
</script>

{#if part.type === "tool-COMPOSIO_MULTI_EXECUTE_TOOL"}
  <MultiExecuteActivity {part} {shimmer} />
{:else if part.type === "tool-createConnection"}
  <CreateConnectionActivity {part} {shimmer} />
{:else if activity}
  <PartActivity {activity} {shimmer} />
{/if}
