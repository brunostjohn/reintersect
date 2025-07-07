<script lang="ts">
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import MessageBoardPostComment from "./MessageBoardPostComment.svelte";

  interface Props {
    teamSlug: string;
    postId: string;
  }

  const { teamSlug, postId }: Props = $props();

  const options = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId })
      .infiniteComments.get.infiniteQueryOptions({ query: { limit: 50 } })
  );
  const messageBoardPostCommentsQuery = createInfiniteQuery(
    reactiveQueryArgs(() => ({ ...options, getNextPageParam: (lastPage) => lastPage.nextCursor }))
  );
</script>

<div class="mb-4 flex flex-col gap-2 px-1">
  {#if $messageBoardPostCommentsQuery.data}
    {#each $messageBoardPostCommentsQuery.data.pages as page, pageIndex (page.nextCursor)}
      {#each page.comments as comment, commentIndex (comment.id)}
        <MessageBoardPostComment
          comment={comment as any}
          {teamSlug}
          {postId}
          isSecondToLastPage={pageIndex >
            Math.min(0, $messageBoardPostCommentsQuery.data.pages.length - 2)}
          isLastComment={commentIndex === page.comments.length - 1}
          fetchMore={() =>
            $messageBoardPostCommentsQuery.hasNextPage &&
            !$messageBoardPostCommentsQuery.isFetchingNextPage &&
            $messageBoardPostCommentsQuery.fetchNextPage()}
        />
      {/each}
    {/each}
  {/if}
</div>
