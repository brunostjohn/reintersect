<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, type queries } from "@reintersect/backend/zero";
  import { analytics } from "$lib/analytics";
  import MessageBoardPostReaction from "$lib/components/teams/MessageBoardPostReaction.svelte";
  import { useZero } from "$lib/components/zero";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
  }

  const { post }: Props = $props();

  const z = useZero();

  const reactMutate = (emoji: string) => {
    analytics.capture("post_reaction_selected", {
      action: "add",
      circle_id: post.teamId,
      emoji,
      post_id: post.id,
      source: "reaction_chip",
    });
    z.mutate(mutators.postReaction.create({ emoji, postId: post.id, id: createId() }));
  };

  const unreactMutate = (emoji: string) => {
    analytics.capture("post_reaction_selected", {
      action: "remove",
      circle_id: post.teamId,
      emoji,
      post_id: post.id,
      source: "reaction_chip",
    });
    z.mutate(mutators.postReaction.delete({ emoji, postId: post.id }));
  };

  const groupedReactions = $derived(
    post.reactions.reduce(
      (acc, reaction) => {
        if (!acc[reaction.emoji]) {
          acc[reaction.emoji] = [];
        }
        acc[reaction.emoji].push(reaction);
        return acc;
      },
      {} as Record<
        string,
        NonNullable<
          QueryResultType<typeof queries.circles.postsInCircle>
        >[number]["reactions"][number][]
      >,
    ),
  );
</script>

{#each Object.entries(groupedReactions) as [ emoji, reaction ] (emoji)}
  <MessageBoardPostReaction {emoji} {reaction} onReact={reactMutate} onUnreact={unreactMutate} />
{/each}
