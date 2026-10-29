<script lang="ts">
  import type { StoriesBriefSectionView, StoryMention } from "./storiesBrief";
  import { m } from "@reintersect/copy/messages";
  import StoriesBriefSentence from "./StoriesBriefSentence.svelte";

  interface Props {
    section: StoriesBriefSectionView;
    mentions: ReadonlyMap<string, StoryMention>;
  }

  const { section, mentions }: Props = $props();
</script>

<section class="flex min-w-0 max-w-[70ch] flex-col gap-1" data-brief-section={section.kind}>
  <div class="flex h-5 items-center" data-brief-heading="">
    <h2 class="min-w-0 truncate text-xs font-medium text-foreground/70">
      {m.stories_brief_section({ section: section.kind })}
    </h2>
  </div>
  <p class="text-pretty text-sm leading-6 text-muted-foreground">
    {#each section.sentences as sentence, index (`${index}:${sentence.text}`)}
      <StoriesBriefSentence {sentence} {mentions} />{" "}
    {/each}
  </p>
</section>
