<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import { storyGateTooltipText } from "#svelte/nodes/story/gateCopy.ts";
  import { STORY_GATE_MARK_CLASS } from "#svelte/nodes/story/visual.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import GateLock from "./GateLock.svelte";
  import GateMarkTooltip from "./GateMarkTooltip.svelte";
  import { markLeadingSpace } from "./leadingSpace.ts";

  interface Props {
    gate: StoryGate | null;
    children: Snippet;
  }

  const { gate, children }: Props = $props();

  const interactive = useRichContentInteractive();
</script>

{#if gate && interactive.current}
  <GateMarkTooltip {gate}>{@render children()}</GateMarkTooltip>
{:else}
  <!-- biome-ignore format: whitespace between the lock and the text renders a visible space -->
  <span class={STORY_GATE_MARK_CLASS} data-story-gate={gate ?? undefined} {@attach markLeadingSpace}><GateLock label={storyGateTooltipText(undefined)} />{@render children()}</span>
{/if}
