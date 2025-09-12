<script lang="ts">
  import { useSession } from "$lib/hooks";
  import MessageBoardPostReaction from "./MessageBoardPostReaction.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    post: ThisPostResult;
  }

  const { post }: Props = $props();

  const session = useSession();
  const z = useZero();

  const reactMutate = async (emoji: string) => {
    z.current.mutate.postReaction.create({ emoji, postId: post.id, id: createId() });
  };

  const unreactMutate = async (emoji: string) => {
    z.current.mutate.postReaction.delete({ emoji, postId: post.id });
  };

  const groupedReactions = $derived(
    post.TeamMessageBoardPostReaction.reduce(
      (acc, reaction) => {
        if (!acc[reaction.emoji]) {
          acc[reaction.emoji] = [];
        }
        acc[reaction.emoji].push(reaction);
        return acc;
      },
      {} as Record<string, ThisPostResult["TeamMessageBoardPostReaction"][number][]>
    )
  );
</script>

{#each Object.entries(groupedReactions) as [emoji, reaction] (emoji)}
  <MessageBoardPostReaction
    {emoji}
    {reaction}
    {session}
    onReact={reactMutate}
    onUnreact={unreactMutate}
  />
{/each}
