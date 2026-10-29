<script lang="ts">
  import type { StoryBriefSentence } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import StoriesBriefSource from "./StoriesBriefSource.svelte";
  import { briefSourceKey } from "./storiesBrief";

  interface Props {
    sources: StoryBriefSentence["sources"];
  }

  const { sources }: Props = $props();
</script>

<div class="flex flex-col gap-0.5" data-brief-sources="">
  <p class="px-1.5 pt-0.5 pb-1 text-xs font-medium text-muted-foreground">
    {m.stories_brief_sources_title()}
  </p>
  <ol class="flex flex-col">
    {#each sources as source (briefSourceKey(source))}
      <StoriesBriefSource {source} />
    {/each}
  </ol>
</div>
