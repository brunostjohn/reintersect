<script lang="ts">
  import type { StoryLiveBlockProps } from "#svelte/nodes/story/types.ts";

  const { kind, storyId }: StoryLiveBlockProps = $props();
</script>

<div
  class="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-[13px]"
  data-story-live-stub={kind}
>
  <span class="font-medium text-foreground">{kind}</span>
  <span class="tabular-nums text-muted-foreground">{storyId}</span>
</div>
