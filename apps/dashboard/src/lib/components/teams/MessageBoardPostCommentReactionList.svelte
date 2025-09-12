<script lang="ts">
  import { useSession } from "$lib/hooks";
  import MessageBoardPostCommentReaction from "./MessageBoardPostCommentReaction.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    comment: ThisPostResult["comments"][number];
  }

  const { comment }: Props = $props();

  const session = useSession();
  const z = useZero();

  const reactMutate = async (emoji: string) => {
    z.current.mutate.commentReaction.create({ emoji, commentId: comment.id, id: createId() });
  };

  const unreactMutate = async (emoji: string) => {
    z.current.mutate.commentReaction.delete({ emoji, commentId: comment.id });
  };

  const groupedReactions = $derived(
    comment.TeamMessageBoardPostCommentReaction.reduce(
      (acc, reaction) => {
        if (!acc[reaction.emoji]) {
          acc[reaction.emoji] = [];
        }
        acc[reaction.emoji].push(reaction);
        return acc;
      },
      {} as Record<
        string,
        ThisPostResult["comments"][number]["TeamMessageBoardPostCommentReaction"][number][]
      >
    )
  );
</script>

{#each Object.entries(groupedReactions) as [emoji, reactions] (emoji)}
  <MessageBoardPostCommentReaction
    {reactions}
    {emoji}
    {session}
    onReact={reactMutate}
    onUnreact={unreactMutate}
  />
{/each}
