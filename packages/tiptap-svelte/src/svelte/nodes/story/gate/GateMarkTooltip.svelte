<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { StoryGateLabel } from "#svelte/nodes/story/types.ts";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { hasQueryData, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { storyGateTooltipText } from "#svelte/nodes/story/gateCopy.ts";
  import { STORY_GATE_MARK_CLASS, STORY_GATE_TOOLTIP_CLASS } from "#svelte/nodes/story/visual.ts";
  import GateLock from "./GateLock.svelte";
  import { markLeadingSpace } from "./leadingSpace.ts";

  interface Props {
    gate: StoryGate;
    children: Snippet;
  }

  const { gate, children }: Props = $props();

  const adapter = useStoryEditorAdapter();
  const query = adapter?.useGateLabel(() => gate) ?? settledQuery<StoryGateLabel>();

  const gateLabel = $derived(hasQueryData(query) ? query.current : undefined);
  const text = $derived(storyGateTooltipText(gateLabel));
</script>

{#snippet lock({ props }: { props: Record<string, unknown> })}
  <GateLock label={text} triggerProps={props} />
{/snippet}

<!-- biome-ignore format: whitespace between the lock and the text renders a visible space -->
<span class={STORY_GATE_MARK_CLASS} data-story-gate={gate} {@attach markLeadingSpace}><Tooltip.Root ignoreNonKeyboardFocus><Tooltip.Trigger child={lock} /><Tooltip.Content side="top" class={STORY_GATE_TOOLTIP_CLASS}>{text}</Tooltip.Content></Tooltip.Root>{@render children()}</span>
