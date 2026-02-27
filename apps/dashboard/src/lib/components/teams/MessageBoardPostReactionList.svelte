<script lang="ts">
  import MessageBoardPostReaction from "./MessageBoardPostReaction.svelte";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post }: Props = $props();

  const z = useZero();

  const reactMutate = async (emoji: string) => {
    z.mutate(mutators.postReaction.create({ emoji, postId: post.id, id: createId() }));
  };

  const unreactMutate = async (emoji: string) => {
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
        NonNullable<QueryResultType<typeof queries.posts.thisPost>>["reactions"][number][]
      >
    )
  );
</script>

{#each Object.entries(groupedReactions) as [emoji, reaction] (emoji)}
  <MessageBoardPostReaction {emoji} {reaction} onReact={reactMutate} onUnreact={unreactMutate} />
{/each}
