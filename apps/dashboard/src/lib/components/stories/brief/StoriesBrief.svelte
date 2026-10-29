<script lang="ts">
  import type { StoryBriefSentence } from "@reintersect/effect/schema";
  import type { StoryMention } from "./storiesBrief";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { provideStoryOpenPrefetch } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import StoriesBriefSection from "./StoriesBriefSection.svelte";
  import { briefSectionsOf } from "./storiesBrief";

  interface Props {
    sentences: ReadonlyArray<StoryBriefSentence>;
    mentions: ReadonlyMap<string, StoryMention>;
    written: boolean;
  }

  const { sentences, mentions, written }: Props = $props();

  provideStoryOpenPrefetch();

  const arrivedEmpty = untrack(() => !written);

  const sections = $derived(arrivedEmpty ? [] : briefSectionsOf(sentences));
</script>

{#if sections.length > 0}
  <section class="@container/brief" aria-label={m.stories_brief_label()} data-stories-brief="">
    <span class="sr-only">{m.circle_chat_machine_written()}</span>
    <div
      class="grid grid-cols-1 gap-x-10 gap-y-5 @[48rem]/brief:auto-cols-fr @[48rem]/brief:grid-flow-col"
    >
      {#each sections as section (section.kind)}
        <StoriesBriefSection {section} {mentions} />
      {/each}
    </div>
  </section>
{/if}
