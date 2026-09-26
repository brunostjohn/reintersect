<script lang="ts">
  import type { TeamReactionRow } from "./types.ts";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import TextReactionRows from "./TextReactionRows.svelte";
  import TextReactionStoryProviders from "./TextReactionStoryProviders.svelte";
  import { groupTextReactions } from "./textReactionGroups.ts";
  import { STORY_TARGET, STORY_VIEWER } from "./textReactionStoryFixtures.ts";

  interface Props {
    reactions: readonly TeamReactionRow[];
    live?: boolean;
  }

  const { reactions, live = true }: Props = $props();

  const group = $derived(groupTextReactions({ reactions, viewerUserId: STORY_VIEWER.userId })[0]);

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
        target={STORY_TARGET}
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
