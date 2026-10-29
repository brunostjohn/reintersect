<script lang="ts">
  import type { StoryMention } from "./storiesBrief";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import { REFERENCE_CHIP_CLASS } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { useStoryProjectionIntent } from "$lib/components/stories/document/storyProjectionIntent";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useStoryOpenIntent } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import { storyDisplayTitle } from "$lib/components/stories/storyTitle";

  interface Props {
    mention: StoryMention;
  }

  const { mention }: Props = $props();

  const projectionIntent = useStoryProjectionIntent();
  const openIntent = useStoryOpenIntent();

  const trackOpen = () => {
    analytics.capture("story_opened", { story_id: mention.id, from: "brief" });
  };
</script>

<a
  href={storyPath(mention.id)}
  {@attach projectionIntent(mention.id)}
  {@attach openIntent?.attach(mention.id)}
  class={cn(REFERENCE_CHIP_CLASS, "gap-1 transition-colors", mention.machine && "text-foreground/75")}
  onclick={trackOpen}
  data-brief-story={mention.id}
>
  <span
    class="flex size-3.5 shrink-0 select-none items-center justify-center text-[0.9em] leading-none"
    aria-hidden="true"
  >
    {#if mention.emoji}
      {mention.emoji}
    {:else}
      <BookOpenText class="size-3.5 text-muted-foreground" />
    {/if}
  </span>
  <span class="min-w-0 truncate">{storyDisplayTitle(mention.title)}</span>
</a>
