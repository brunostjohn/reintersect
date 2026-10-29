<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { provideStoryOpenPrefetch } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import PaneStoryLink from "./PaneStoryLink.svelte";
  import PaneStoryMenu from "./PaneStoryMenu.svelte";
  import PaneStoryMore from "./PaneStoryMore.svelte";
  import { openPaneStory } from "./paneStoryOpen";

  interface Props {
    postId: string;
    visible?: boolean;
  }

  interface FirstPaint {
    readonly postId: string;
    readonly known: boolean;
  }

  const { postId, visible = true }: Props = $props();

  provideStoryOpenPrefetch();

  let firstPaint = $state.raw<FirstPaint | null>(null);

  const sources = useZeroQuery(() => queries.stories.forConversation({ postId }));
  const current = $derived(sources.stale ? [] : (sources.current ?? []));
  const known = $derived(
    !sources.stale &&
      (sources.complete || sources.incompleteWithData || sources.error !== undefined),
  );
  const first = $derived(Option.getOrUndefined(Array.head(current)));
  const story = $derived(first?.story);
  const rest = $derived(Array.drop(current, 1));
  const missedFirstPaint = $derived(firstPaint?.postId === postId && !firstPaint.known);

  $effect.pre(() => {
    if (!visible || untrack(() => firstPaint)?.postId === postId) return;

    firstPaint = { postId, known: untrack(() => known) };
  });
</script>

{#if visible && !missedFirstPaint && first && story}
  <div
    class="-ms-1 flex h-7 min-w-0 items-center gap-1 text-[13px] leading-5"
    data-pane-story-line={first.storyId}
  >
    <span class="shrink-0 ps-1 text-muted-foreground">{m.stories_pane_part_of()}</span>
    <PaneStoryLink
      storyId={first.storyId}
      emoji={story.emoji}
      title={story.title}
      titleSource={story.titleSource}
      class="h-7 px-1 hover:bg-muted/50"
    />
    {#if rest.length > 0}
      <PaneStoryMore sources={rest} />
    {/if}
    <div class="ms-auto flex shrink-0">
      <PaneStoryMenu sourceId={first.id} onopen={() => openPaneStory(first.storyId)} />
    </div>
  </div>
{/if}
