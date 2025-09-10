<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { NewPost, MessageBoardEmptyState, MessageBoardPostPreview } from "$lib/components/teams";
  import { useSession, useTitle } from "$lib/hooks";
  import { postsInCircle, thisCircle } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";

  const { data }: PageProps = $props();

  const session = useSession();

  const postsInCircleQuery = useZeroQuery(() =>
    postsInCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      data.slug
    )
  );

  const teamQuery = useZeroQuery(() =>
    thisCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      data.slug
    )
  );

  useTitle((titleStore) => {
    if (teamQuery.current?.emoji && teamQuery.current?.name) {
      titleStore.title = `${teamQuery.current?.emoji}${teamQuery.current?.name} | Reintersect`;
    }
  });
</script>

<NewPost teamName={teamQuery.current?.name} teamSlug={data.slug} />
<div class="mt-8 flex flex-col gap-4">
  {#if postsInCircleQuery.current && !postsInCircleQuery.isFetching}
    {#each postsInCircleQuery.current as post (post.id)}
      <MessageBoardPostPreview
        {post}
        teamSlug={data.slug}
        isLastPost={false}
        sessionStore={session}
      />
    {:else}
      <MessageBoardEmptyState />
    {/each}
  {/if}
  {#if postsInCircleQuery.isFetching}
    <div class="flex flex-col gap-4">
      {#each Array(2) as _, i (i)}
        <Skeleton class="h-64 w-full" />
      {/each}
    </div>
  {/if}
</div>
