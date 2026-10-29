<script lang="ts">
  import type { StoryForConversationRow } from "@reintersect/zero";
  import PaneStoryLink from "./PaneStoryLink.svelte";
  import PaneStoryMenu from "./PaneStoryMenu.svelte";
  import { openPaneStory } from "./paneStoryOpen";

  interface Props {
    source: StoryForConversationRow;
    onopen: () => void;
  }

  const { source, onopen }: Props = $props();

  const open = () => {
    onopen();
    openPaneStory(source.storyId);
  };
</script>

{#if source.story}
  <li class="flex h-8 min-w-0 items-center gap-1 pe-0.5" data-pane-story-more-row={source.storyId}>
    <PaneStoryLink
      storyId={source.storyId}
      emoji={source.story.emoji}
      title={source.story.title}
      titleSource={source.story.titleSource}
      class="h-8 min-w-0 flex-1 px-2 text-[13px] leading-5 hover:bg-muted/50"
      {onopen}
    />
    <PaneStoryMenu sourceId={source.id} onopen={open} />
  </li>
{/if}
