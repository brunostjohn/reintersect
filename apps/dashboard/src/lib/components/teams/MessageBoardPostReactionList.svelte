<script lang="ts">
  import { queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import MessageBoardPostReaction from "./MessageBoardPostReaction.svelte";
  import {
    optimisticCreateReactionInfinite,
    optimisticCreateReactionNonInfinite,
    optimisticRevertReactionInfinite,
    optimisticRevertReactionNonInfinite,
  } from "./reactionMutations";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";

  interface Props {
    post: ThisPostResult;
    teamSlug: string;
    viewingInfinite?: boolean;
  }

  const { post, teamSlug, viewingInfinite = false }: Props = $props();

  const session = useSession();

  const queryClient = useQueryClient();
  const queryStoreOptions = $derived(
    viewingInfinite
      ? queries.team({ slug: teamSlug }).infiniteMessageBoardPost.get.infiniteQueryOptions()
      : queries.team({ slug: teamSlug }).messageBoardPost({ postId: post.id }).get.queryOptions()
  );

  const infiniteQueryOptions = $derived(
    queries.team({ slug: teamSlug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
      query: { limit: 10 },
    })
  );
  const nonInfiniteQueryOptions = $derived(
    queries.team({ slug: teamSlug }).messageBoardPost({ postId: post.id }).get.queryOptions()
  );

  const reactMutationOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .reaction.post.mutationOptions()
  );
  const reactMutation = createMutation(reactiveQueryArgs(() => reactMutationOptions));

  const reactMutate = async (emoji: string) => {
    await queryClient.cancelQueries(queryStoreOptions);
    if (!viewingInfinite) {
      optimisticCreateReactionNonInfinite(emoji, queryClient, session, teamSlug, post.id);
    } else {
      optimisticCreateReactionInfinite(emoji, queryClient, session, teamSlug, post.id);
    }
    await $reactMutation.mutateAsync(
      { emoji },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries(infiniteQueryOptions);
          await queryClient.invalidateQueries(nonInfiniteQueryOptions);
          await queryClient.refetchQueries(infiniteQueryOptions);
          await queryClient.refetchQueries(nonInfiniteQueryOptions);
        },
        onError: async (error) => {
          if (!viewingInfinite) {
            optimisticRevertReactionNonInfinite(emoji, queryClient, session, teamSlug, post.id);
          } else {
            optimisticRevertReactionInfinite(emoji, queryClient, session, teamSlug, post.id);
          }
          toast.error("Failed to add reaction");
          captureException(error);

          await queryClient.invalidateQueries(infiniteQueryOptions);
          await queryClient.invalidateQueries(nonInfiniteQueryOptions);
          await queryClient.refetchQueries(infiniteQueryOptions);
          await queryClient.refetchQueries(nonInfiniteQueryOptions);
        },
      }
    );
  };

  const unreactMutationOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .reaction.delete.mutationOptions()
  );
  const unreactMutation = createMutation(reactiveQueryArgs(() => unreactMutationOptions));

  const unreactMutate = async (emoji: string) => {
    await queryClient.cancelQueries(queryStoreOptions);
    const oldData = queryClient.getQueryData<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["get"]
    >(queryStoreOptions.queryKey);
    if (!viewingInfinite) {
      optimisticRevertReactionNonInfinite(emoji, queryClient, session, teamSlug, post.id);
    } else {
      optimisticRevertReactionInfinite(emoji, queryClient, session, teamSlug, post.id);
    }
    await $unreactMutation.mutateAsync(
      { emoji },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries(queryStoreOptions);
          await queryClient.refetchQueries(queryStoreOptions);
        },
        onError: (error) => {
          if (!viewingInfinite) {
            queryClient.setQueryData(queryStoreOptions.queryKey, oldData);
          }
          toast.error("Failed to remove reaction");
          captureException(error);
        },
      }
    );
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
