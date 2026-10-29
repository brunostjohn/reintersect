<script lang="ts">
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import { cn } from "@reintersect/ui/utils";
  import { String } from "effect";
  import { useStoryProjectionIntent } from "$lib/components/stories/document/storyProjectionIntent";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useStoryOpenIntent } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import { storyDisplayTitle } from "$lib/components/stories/storyTitle";
  import { capturePaneStoryOpen } from "./paneStoryOpen";

  interface Props {
    storyId: string;
    emoji: string | null;
    title: string;
    titleSource: "machine" | "person";
    class?: string;
    onopen?: () => void;
  }

  const { storyId, emoji, title, titleSource, class: className, onopen }: Props = $props();

  const projectionIntent = useStoryProjectionIntent();
  const openIntent = useStoryOpenIntent();

  const untitled = $derived(String.isEmpty(String.trim(title)));
  const muted = $derived(untitled || titleSource === "machine");

  const open = () => {
    capturePaneStoryOpen(storyId);
    onopen?.();
  };
</script>

<a
  href={storyPath(storyId)}
  {@attach projectionIntent(storyId)}
  {@attach openIntent?.attach(storyId)}
  class={cn(
    "group/story flex min-w-0 items-center gap-1.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className,
  )}
  onclick={open}
  data-pane-story-link={storyId}
>
  <span
    class="flex size-4 shrink-0 items-center justify-center text-[13px] leading-none"
    aria-hidden="true"
  >
    {#if emoji}
      {emoji}
    {:else}
      <BookOpenText class="size-3.5 text-muted-foreground" />
    {/if}
  </span>
  <span
    class={cn(
      "min-w-0 truncate transition-colors group-hover/story:text-foreground",
      muted ? "text-muted-foreground" : "text-foreground/80",
    )}
  >
    {storyDisplayTitle(title)}
  </span>
</a>
