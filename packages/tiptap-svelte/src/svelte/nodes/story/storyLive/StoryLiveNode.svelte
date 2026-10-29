<script lang="ts">
  import { StoryLiveKindSchema } from "@reintersect/effect/schema";
  import { Option, Schema } from "effect";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { STORY_LIVE_BLOCK_CLASS } from "#svelte/nodes/story/visual.ts";

  interface Props {
    kind?: unknown;
  }

  const { kind }: Props = $props();

  const adapter = useStoryEditorAdapter();

  const liveKind = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(StoryLiveKindSchema)(kind)),
  );
  const LiveBlock = $derived(adapter?.liveBlock);
</script>

{#if adapter && LiveBlock && liveKind}
  <div
    class={STORY_LIVE_BLOCK_CLASS}
    contenteditable="false"
    data-story-live={liveKind}
    data-anchor-skip=""
    data-rei-copy-ignore
  >
    <LiveBlock kind={liveKind} storyId={adapter.storyId} />
  </div>
{/if}
