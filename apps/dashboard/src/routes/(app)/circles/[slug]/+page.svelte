<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { queries, reactiveQueryArgs } from "$lib";
  import type { PageProps } from "./$types";
  import { NewPost, MessageBoardEmptyState, MessageBoardPostPreview } from "$lib/components/teams";
  import { useSession, useEdenWebSocket, useTitleOverride } from "$lib/hooks";
  import { createInfiniteQuery, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { edenRaw } from "$lib/backendClient";
  import SuperJSON from "superjson";
  import {
    handleNewTeamPost,
    handleDeleteTeamPost,
    handleUpdateTeamPost,
  } from "$lib/hooks/subscribeTeamPosts.svelte";
  import { onMount } from "svelte";
  import { postsInCircle } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";

  const { data }: PageProps = $props();

  const options = $derived(
    queries.team({ slug: data.slug }).infiniteMessageBoardPost.get.infiniteQueryOptions({
      query: { limit: 10 },
    })
  );
  const teamMessageBoardPostQuery = createInfiniteQuery(
    reactiveQueryArgs(() => ({ ...options, getNextPageParam: (lastPage) => lastPage?.nextCursor }))
  );

  const zeroQuery = useZeroQuery(() =>
    postsInCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      data.slug
    )
  );

  const session = useSession();
  const { user } = $derived(session);
  const userId = $derived(user?.id);
  const queryClient = useQueryClient();

  const teamOptions = $derived(queries.team({ slug: data.slug }).get.queryOptions());
  const teamQuery = createQuery(reactiveQueryArgs(() => teamOptions));

  let getSocket = $state(() =>
    edenRaw.team({ slug: data.slug }).listenMessageBoardPost.subscribe()
  );
  $effect(() => {
    getSocket = () => edenRaw.team({ slug: data.slug }).listenMessageBoardPost.subscribe();
  });

  const teamPostSocket = useEdenWebSocket(
    () => getSocket,
    () => ({
      onMessage: async (_, { data: newData }) => {
        const { message } = newData as { message: string };
        if (!(typeof message === "string")) return;
        const parsedData = SuperJSON.parse(message) as Message;
        const vals = () => ({ slug: data.slug, queryClient, userId });
        await handleNewTeamPost(parsedData, vals);
        await handleDeleteTeamPost(parsedData, vals);
        await handleUpdateTeamPost(parsedData, vals);
      },
    })
  );

  const fetchNextPage = () =>
    $teamMessageBoardPostQuery.hasNextPage &&
    !$teamMessageBoardPostQuery.isFetchingNextPage &&
    $teamMessageBoardPostQuery.fetchNextPage();

  const listItemComponent = () =>
    import("$lib/components/teams/MessageBoardPostPreview.svelte").then(
      ({ default: component }) => component
    );

  const titleStore = useTitleOverride();

  onMount(() => {
    const unsub = teamQuery.subscribe((data) => {
      if (!data.data?.emoji || !data.data?.name) return;

      titleStore.title = `${data.data?.emoji}${data.data?.name} | Reintersect`;
    });

    return () => {
      unsub();
      titleStore.clear();
    };
  });
</script>

<NewPost teamName={$teamQuery.data?.name!} teamSlug={data.slug} />
<div class="mt-8 flex flex-col gap-4">
  {#if zeroQuery.current && zeroQuery.details.type === "complete"}
    {#each zeroQuery.current as post (post.id)}
      <!-- {#await listItemComponent() then MessageBoardPostPreview} -->
      <MessageBoardPostPreview
        {post}
        teamSlug={data.slug}
        isLastPost={false}
        {fetchNextPage}
        sessionStore={session}
      />
      <!-- {/await} -->
    {:else}
      <MessageBoardEmptyState />
    {/each}
  {/if}
  {#if zeroQuery.details.type !== "complete"}
    <div class="flex flex-col gap-4">
      {#each Array(2) as _, i (i)}
        <Skeleton class="h-64 w-full" />
      {/each}
    </div>
  {/if}
</div>
