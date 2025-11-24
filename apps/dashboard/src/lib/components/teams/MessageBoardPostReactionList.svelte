<script lang="ts">
  import MessageBoardPostReaction from "./MessageBoardPostReaction.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    post: NonNullable<ThisPostResult>;
  }

  const { post }: Props = $props();

  const z = useZero();

  const reactMutate = async (emoji: string) => {
    z.mutate.postReaction.create({ emoji, postId: post.id, id: createId() });
  };

  const unreactMutate = async (emoji: string) => {
    z.mutate.postReaction.delete({ emoji, postId: post.id });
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
      {} as Record<string, NonNullable<ThisPostResult>["reactions"][number][]>
    )
  );
</script>

{#each Object.entries(groupedReactions) as [emoji, reaction] (emoji)}
  <MessageBoardPostReaction {emoji} {reaction} onReact={reactMutate} onUnreact={unreactMutate} />
{/each}
