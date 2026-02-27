<script lang="ts">
  import MessageBoardPostCommentReaction from "./MessageBoardPostCommentReaction.svelte";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";

  interface Props {
    comment: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
  }

  const { comment }: Props = $props();

  const z = useZero();

  const reactMutate = async (emoji: string) => {
    z.mutate(mutators.commentReaction.create({ emoji, commentId: comment.id, id: createId() }));
  };

  const unreactMutate = async (emoji: string) => {
    z.mutate(mutators.commentReaction.delete({ emoji, commentId: comment.id }));
  };

  const groupedReactions = $derived(
    comment.reactions.reduce(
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
          QueryResultType<typeof queries.posts.thisPost>
        >["comments"][number]["reactions"][number][]
      >
    )
  );
</script>

{#each Object.entries(groupedReactions) as [emoji, reactions] (emoji)}
  <MessageBoardPostCommentReaction
    {reactions}
    {emoji}
    onReact={reactMutate}
    onUnreact={unreactMutate}
  />
{/each}
