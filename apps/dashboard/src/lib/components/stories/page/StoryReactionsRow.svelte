<script lang="ts">
  import type { StoryReactionSource } from "./storyReactions";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Popover } from "@reintersect/ui";
  import { Array } from "effect";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import {
    groupReactionActors,
    memberReactionActor,
  } from "$lib/components/reactions/reactionActors";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { storyLevelReactions } from "./storyReactions";

  interface Props {
    reactions: ReadonlyArray<StoryReactionSource>;
    orphanedAnchorKeys?: ReadonlySet<string>;
    emojiTeamId?: string | null;
    onreact: (emoji: string) => void;
    onunreact: (emoji: string) => void;
  }

  const {
    reactions,
    orphanedAnchorKeys = new Set(),
    emojiTeamId = null,
    onreact,
    onunreact,
  }: Props = $props();

  const groups = $derived(
    groupReactionActors(
      Array.map(
        storyLevelReactions({ reactions, orphanedAnchorKeys }),
        ({ id, emoji, member }) => ({
          id,
          emoji,
          member,
        }),
      ),
      memberReactionActor,
    ),
  );
</script>

<div class="flex min-h-7 flex-wrap items-center gap-x-0 gap-y-1" data-story-reactions="">
  {#if groups.length > 0}
    <ReactionGroupScope {groups}>
      {#each groups as { emoji, actors } (emoji)}
        <ReactionChip {emoji} {actors} compact onReact={onreact} onUnreact={onunreact} />
      {/each}
    </ReactionGroupScope>
  {/if}

  <ReactionPicker teamId={emojiTeamId} onReactionSelect={onreact}>
    <Popover.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class="ml-1 inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60 [@media(pointer:coarse)]:size-9"
          aria-label={m.common_actions_add_a_reaction()}
          data-story-reaction-add=""
        >
          <SmilePlus class="size-[18px]" aria-hidden="true" />
        </button>
      {/snippet}
    </Popover.Trigger>
  </ReactionPicker>
</div>
