<script lang="ts">
  import type { ReactionActor } from "$lib/components/reactions/reactionActors";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { Array } from "effect";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import { type ArchiveReaction, archiveReactionKey, archiveReactions } from "./archiveReactions";

  interface Props {
    reactions: unknown;
  }

  const { reactions }: Props = $props();

  const customEmoji = useOptionalCustomEmojiAdapter();

  const visibleReactions = $derived(archiveReactions(reactions));

  const actorsOf = (reaction: ArchiveReaction): ReactionActor[] =>
    Array.makeBy(reaction.count, (index) => ({
      id: reaction.sourceUserIds[index] ?? `${reaction.name}-${index}`,
      anchorKeys: [],
      hasWholeReaction: true,
    }));
</script>

{#if visibleReactions.length > 0}
  <div class="-mx-[3px] mt-1 flex flex-wrap items-center">
    {#each visibleReactions as reaction (reaction.name)}
      <ReactionChip
        emoji={archiveReactionKey(reaction, customEmoji)}
        actors={actorsOf(reaction)}
        live={false}
      />
    {/each}
  </div>
{/if}
