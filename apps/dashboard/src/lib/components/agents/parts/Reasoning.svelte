<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { getReasoningDetail } from "$lib/components/agents/parts/activity";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";

  const { part, isLast, shimmer }: ChainPartProps<"reasoning"> = $props();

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
>
  <ChainPartActivity {part} {shimmer} />

  {#snippet detail()}
    <AgentMarkdown
      content={reasoningText}
      class="compactProse text-muted-foreground pt-1 text-[13px] [&_:is(p,ol,ul,li,blockquote)]:text-muted-foreground"
    />
  {/snippet}
</ChainStep>
