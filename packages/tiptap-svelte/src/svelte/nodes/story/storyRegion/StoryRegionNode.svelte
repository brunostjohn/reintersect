<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { StoryRegionKindSchema } from "@reintersect/effect/schema";
  import { Match, Option, Schema } from "effect";
  import { STORY_REGION_LABEL_CLASS } from "#svelte/nodes/story/visual.ts";

  interface Props {
    kind?: unknown;
  }

  const { kind }: Props = $props();

  const regionKind = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(StoryRegionKindSchema)(kind)),
  );
  const label = $derived(
    Match.value(regionKind).pipe(
      Match.when("now", () => m.editor_stories_region_now()),
      Match.when("history", () => m.editor_stories_region_history()),
      Match.orElse(() => null),
    ),
  );
</script>

{#if regionKind && label}
  <h2 class={STORY_REGION_LABEL_CLASS} data-story-region={regionKind} data-rei-copy-ignore>
    {label}
  </h2>
{/if}
