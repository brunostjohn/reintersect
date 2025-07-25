<script lang="ts">
  import { useSession } from "$lib/hooks";
  import type { InferOutput } from "$lib/backendClient";
  import MessageReaction from "./MessageReaction.svelte";

  interface Props {
    reactions: InferOutput["message"][":toMemberId"]["get"]["messages"][number]["reactions"];
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    messageId: string;
  }

  const session = useSession();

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
        InferOutput["message"][":toMemberId"]["get"]["messages"][number]["reactions"][number][]
      >
    )
  );
</script>

<div class="flex flex-wrap items-center gap-1 pb-2 pt-1">
  {#each Object.entries(groupedReactions) as [emoji, reactions] (emoji)}
    <MessageReaction
      {session}
      {reactions}
      {emoji}
      onReact={() => createReaction(messageId, emoji)}
      onUnreact={() => removeReaction(messageId, emoji)}
    />
  {/each}
</div>
