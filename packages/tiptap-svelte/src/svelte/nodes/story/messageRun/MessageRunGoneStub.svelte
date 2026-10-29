<script lang="ts">
  import type { StoryMessageRunProps } from "#svelte/nodes/story/types.ts";
  import { STORY_MESSAGE_RUN_GONE_ATTRIBUTE } from "#svelte/nodes/story/visual.ts";

  const _props: StoryMessageRunProps = $props();
</script>

<span hidden {...{ [STORY_MESSAGE_RUN_GONE_ATTRIBUTE]: "" }}></span>
