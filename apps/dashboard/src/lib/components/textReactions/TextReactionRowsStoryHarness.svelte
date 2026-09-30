<script lang="ts">
  import type { TeamReactionRow, TextReactionPresentation } from "./types.ts";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { teamReactionActor } from "$lib/components/reactions/reactionActors";
  import TextReactionRows from "./TextReactionRows.svelte";
  import TextReactionStoryProviders from "./TextReactionStoryProviders.svelte";
  import { groupTextReactions } from "./textReactionGroups.ts";
  import { STORY_TARGET, STORY_VIEWER } from "./textReactionStoryFixtures.ts";

  interface Props {
    reactions: readonly TeamReactionRow[];
    live?: boolean;
    presentation?: TextReactionPresentation;
  }

  const { reactions, live = true, presentation = "member" }: Props = $props();

  const group = $derived(
    groupTextReactions({
      reactions,
      actorOf: teamReactionActor,
      viewerKey: STORY_VIEWER.userId,
    })[0],
  );

  let lastAction = $state<string | null>(null);
</script>

<TextReactionStoryProviders>
  <div
    class={cn(
      COMPACT_MENU_CONTENT_CLASS,
      "min-w-60 max-w-[22rem] [&_[role=img]>span]:ring-primary-foreground",
    )}
  >
    {#if group}
      <TextReactionRows
        {group}
        id={STORY_TARGET.id}
        viewerKey={STORY_VIEWER.userId}
        {presentation}
        {live}
        onReact={(emoji) => (lastAction = `Added ${emoji}`)}
        onUnreact={(emoji) => (lastAction = `Removed ${emoji}`)}
      />
    {/if}
  </div>
  {#if lastAction}
    <p class="mt-2 text-xs text-muted-foreground">{lastAction}</p>
  {/if}
</TextReactionStoryProviders>
