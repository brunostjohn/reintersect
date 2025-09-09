<script lang="ts">
  import { queries } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import MessageBoardPostCommentReaction from "./MessageBoardPostCommentReaction.svelte";
  import {
    optimisticCommentReactionInfinite,
    optimisticRevertCommentReactionInfinite,
  } from "./commentReactionMutation";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";

  interface Props {
    comment: ThisPostResult["comments"][number];
    postId: string;
    teamSlug: string;
  }

  const { comment, teamSlug, postId }: Props = $props();

  const session = useSession();
  const queryClient = useQueryClient();

  const infiniteKey = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId })
      .infiniteComments.get.infiniteQueryOptions({ query: { limit: 4 } }).queryKey
  );

  const reactMutationOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId })
      .comment({ commentId: comment.id })
      .reaction.post.mutationOptions()
  );
  const reactMutation = createMutation(reactiveQueryArgs(() => reactMutationOptions));

  const reactMutate = async (emoji: string) => {
    await queryClient.cancelQueries(infiniteKey);
    const oldData = queryClient.getQueryData(infiniteKey);
    optimisticCommentReactionInfinite(emoji, queryClient, session, teamSlug, postId, comment.id);
    await $reactMutation.mutateAsync(
      { emoji },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries(infiniteKey);
          await queryClient.refetchQueries(infiniteKey);
        },
        onError: async (error) => {
          queryClient.setQueryData(infiniteKey, oldData);
          toast.error("Failed to add reaction");
          captureException(error);
        },
      }
    );
  };

  const unreactMutationOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId })
      .comment({ commentId: comment.id })
      .reaction.delete.mutationOptions()
  );
  const unreactMutation = createMutation(reactiveQueryArgs(() => unreactMutationOptions));

  const unreactMutate = async (emoji: string) => {
    await queryClient.cancelQueries(infiniteKey);
    const oldData = queryClient.getQueryData(infiniteKey);
    optimisticRevertCommentReactionInfinite(
      emoji,
      queryClient,
      session,
      teamSlug,
      postId,
      comment.id
    );
    await $unreactMutation.mutateAsync(
      { emoji },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries(infiniteKey);
          await queryClient.refetchQueries(infiniteKey);
        },
        onError: (error) => {
          queryClient.setQueryData(infiniteKey, oldData);
          toast.error("Failed to remove reaction");
          captureException(error);
        },
      }
    );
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
