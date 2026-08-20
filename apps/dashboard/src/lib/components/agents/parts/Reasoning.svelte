<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { getReasoningDetail } from "$lib/components/agents/parts/activity";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";

  const { part, isLast, shimmer, interactive = false }: ChainPartProps<"reasoning"> = $props();

  const reasoningText = $derived(getReasoningDetail(part));
  const hasDetail = $derived(reasoningText.length > 0);
  const streaming = $derived(part.state === "streaming" && shimmer && hasDetail);

  let expanded = $state(false);
</script>

<ChainStep
  {isLast}
  open={streaming || expanded}
  onOpenChange={(next) => (expanded = next)}
  expandable={hasDetail}
  {interactive}
>
  <ChainPartActivity {part} {shimmer} />

  {#snippet detail()}
    <AgentMarkdown content={reasoningText} class="opacity-50" />
  {/snippet}
</ChainStep>
