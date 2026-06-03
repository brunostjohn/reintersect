<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import {
    groupReactionActors,
    memberReactionActor,
  } from "$lib/components/reactions/reactionActors";

  interface Props {
    reactions: NonNullable<
      NonNullable<QueryResultType<typeof queries.people.messagesPaginated>>[number]["reactions"]
    >;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    messageId: string;
  }

  const { reactions, createReaction, removeReaction, messageId }: Props = $props();

  const reactionGroups = $derived(groupReactionActors(reactions, memberReactionActor));
</script>

<div class="flex flex-wrap items-center gap-0 pb-2 pt-1">
  {#each reactionGroups as { emoji, actors } (emoji)}
    <ReactionChip
      {emoji}
      {actors}
      tooltipTestId="reactionTooltip"
      onReact={() => createReaction(messageId, emoji)}
      onUnreact={() => removeReaction(messageId, emoji)}
    />
  {/each}
</div>
