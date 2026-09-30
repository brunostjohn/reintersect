<script lang="ts">
  import type { TeamReactionRow } from "./types.ts";
  import {
    MaybeStaticContent,
    READ_ONLY_RICH_TEXT_CONFIG,
    rangeFromAnchor,
  } from "@reintersect/tiptap-svelte";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import { groupReactionActors, teamReactionActor } from "$lib/components/reactions/reactionActors";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionMarkers from "./TextReactionMarkers.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";
  import { DENSE_DOCUMENT, STORY_DOCUMENT, STORY_TARGET } from "./textReactionStoryFixtures.ts";
  import { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";

  interface Props {
    reactions: readonly TeamReactionRow[];
    open: boolean;
    tap: boolean;
    dense?: boolean;
  }

  const { reactions, open, tap, dense = false }: Props = $props();

  const anchors = useTextReactionAnchors(() => ({ target: STORY_TARGET, reactions }));

  const chipGroups = $derived(groupReactionActors(reactions, teamReactionActor));
  const firstGroup = $derived(anchors.groups[0]);

  $effect(() => {
    const { container } = anchors;
    const anchor = firstGroup?.anchor;
    if (!(open || tap) || container === null || anchor === undefined) return;

    const frame = requestAnimationFrame(() => {
      const rect = rangeFromAnchor({ container, anchor })?.getClientRects()[0];
      if (rect === undefined) return;

      const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
      container.dispatchEvent(new MouseEvent("click", { ...point, bubbles: true }));
    });

    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="relative">
  <MaybeStaticContent
    content={dense ? DENSE_DOCUMENT : STORY_DOCUMENT}
    memoKey={dense ? "text-reaction-story-dense" : "text-reaction-story"}
    config={READ_ONLY_RICH_TEXT_CONFIG}
    type="posts"
    {@attach anchors.attachment}
    class="text-base"
  />
  <TextReactionMarkers {anchors} />
</div>

<div class="mt-3 flex flex-wrap items-center">
  <ReactionGroupScope groups={chipGroups}>
    {#each chipGroups as { emoji, actors } (emoji)}
      <ReactionChip {emoji} {actors} />
    {/each}
  </ReactionGroupScope>
</div>

<p class="mt-2 text-xs text-muted-foreground" data-testid="text-reaction-orphaned-count">
  {anchors.orphanedKeys.size}
  reaction ranges no longer match the text
</p>

<TextReactionPopover {anchors} />
<TextReactionDrawer {anchors} />
