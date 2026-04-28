<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Tooltip } from "@reintersect/ui";
  import MessageReaction from "$lib/components/dms/MessageReaction.svelte";

  interface Props {
    reactions: NonNullable<
      NonNullable<QueryResultType<typeof queries.people.messagesPaginated>>[number]["reactions"]
    >;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    messageId: string;
  }

  const { reactions, createReaction, removeReaction, messageId }: Props = $props();

  const groupedReactions = $derived(
    reactions.reduce(
      (acc, reaction) => {
        const key = reaction.emoji;
        if (!acc[key]) {
          acc[key] = [];
        }
        acc[key].push(reaction);

        return acc;
      },
      {} as Record<
        string,
        NonNullable<
          NonNullable<QueryResultType<typeof queries.people.messagesPaginated>>[number]["reactions"]
        >[number][]
      >,
    ),
  );
</script>

<Tooltip.Provider>
  <div class="flex flex-wrap items-center gap-1 pb-2 pt-1">
    {#each Object.entries(groupedReactions) as [ emoji, reactions ] (emoji)}
      <MessageReaction
        {reactions}
        {emoji}
        onReact={() => createReaction(messageId, emoji)}
        onUnreact={() => removeReaction(messageId, emoji)}
      />
    {/each}
  </div>
</Tooltip.Provider>
