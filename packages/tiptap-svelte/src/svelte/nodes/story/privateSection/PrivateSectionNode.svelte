<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { StoryGateSchema } from "@reintersect/effect/schema";
  import { Option, Schema } from "effect";
  import {
    STORY_PRIVATE_CONTENT_CLASS,
    STORY_PRIVATE_SECTION_CLASS,
  } from "#svelte/nodes/story/visual.ts";
  import GateChip from "./GateChip.svelte";
  import GateLabel from "./GateLabel.svelte";

  interface Props {
    gate?: unknown;
    blockId?: unknown;
    contentAttributes?: Record<string, string>;
    children?: Snippet;
  }

  const { gate, blockId, contentAttributes, children }: Props = $props();

  const storyGate = $derived(Option.getOrNull(Schema.decodeUnknownOption(StoryGateSchema)(gate)));
  const sectionBlockId = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(Schema.NonEmptyString)(blockId)),
  );
</script>

<section class={STORY_PRIVATE_SECTION_CLASS} data-story-private-section="">
  {#if storyGate}
    <GateLabel gate={storyGate} blockId={sectionBlockId} />
  {:else}
    <GateChip text={m.editor_stories_gate_private()} />
  {/if}
  <!-- biome-ignore format: the content keeps white-space, so a line break inside it renders a blank line -->
  <div class={STORY_PRIVATE_CONTENT_CLASS} data-story-private-content="" {...contentAttributes}>{#if children}<div style="white-space: inherit;">{@render children()}</div>{/if}</div>
</section>
