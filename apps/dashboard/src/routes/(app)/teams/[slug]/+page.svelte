<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { eden, reactiveQueryArgs } from "$lib";
  import type { PageProps } from "./$types";
  import {
    NewPost,
    MessageBoardPost,
    TeamWrapper,
    MessageBoardEmptyState,
  } from "$lib/components/teams";
  import { useNewTeamPost, useSession } from "$lib/hooks";

  const { data }: PageProps = $props();

  const teamMessageBoardPostQuery = eden
    .team(reactiveQueryArgs(() => ({ slug: data.slug })))
    .infiniteMessageBoardPost.get.createInfiniteQuery(
      {
        limit: 10,
      },
      {
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }
    );

  const utils = eden.getUtils();
  const session = useSession();
  const { user } = $derived(session);
  const userId = $derived(user?.id);

  useNewTeamPost(() => ({ slug: data.slug, utils, userId }));
</script>

<TeamWrapper teamSlug={data.slug}>
  {#snippet child({ name })}
    <NewPost teamName={name} teamSlug={data.slug} />
    <div class="mt-8 flex flex-col gap-4">
      {#if $teamMessageBoardPostQuery.data}
        {#each $teamMessageBoardPostQuery.data?.pages?.flatMap((page) => page.posts) as post (post.id)}
          <MessageBoardPost
            {post}
            teamSlug={data.slug}
            isLastPost={false}
            fetchNextPage={() =>
              $teamMessageBoardPostQuery.hasNextPage &&
              !$teamMessageBoardPostQuery.isFetchingNextPage &&
              $teamMessageBoardPostQuery.fetchNextPage()}
          />
        {:else}
          <MessageBoardEmptyState />
        {/each}
      {/if}
      {#if $teamMessageBoardPostQuery.isLoading}
        <div class="flex flex-col gap-4">
          {#each Array(2) as _}
            <Skeleton class="h-64 w-full" />
          {/each}
        </div>
      {/if}
      {#if $teamMessageBoardPostQuery.isFetchingNextPage}
        <div
          class="align-center text-muted-foreground flex w-full animate-pulse items-center justify-center gap-1"
        >
          <LoaderCircle class="size-4 animate-spin" />
          <p class="text-sm">Loading more posts...</p>
        </div>
      {/if}
    </div>
  {/snippet}
</TeamWrapper>
