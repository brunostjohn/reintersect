<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Avatar } from "@reintersect/ui";
  // import { useUnreadComments } from "$lib/hooks";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { fly } from "svelte/transition";
  import { eq, PostRPCClient } from "$lib/effect";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
  }

  const { post }: Props = $props();

  // const unreadComments = useUnreadComments(() => ({ post }));

  const highCommentersQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["highCommenters", post.id, post.commentCount],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* PostRPCClient;

        return yield* client.GetHighCommenters({ postId: post.id });
      }),
    }),
  );
</script>

<div
  class="flex max-h-8 min-h-8 w-fit shrink-0 basis-auto items-center gap-2 rounded-full border border-muted-foreground/20 px-2.5 py-1.5"
>
  <div class="flex items-center -space-x-2">
    {#if highCommentersQuery.data}
      {#each highCommentersQuery.data as commenter (commenter.authorId)}
        <Avatar.Root class="size-4">
          <Avatar.Image src={wrapApollo(commenter.image)} alt={commenter.firstName} />
          <Avatar.Fallback class="text-[0.4rem]">
            {commenter.firstName?.[0].toUpperCase()}{commenter.lastName?.[0].toUpperCase()}
          </Avatar.Fallback>
        </Avatar.Root>
      {/each}
    {/if}
  </div>
  <div class="relative">
    <p class="text-xs text-transparent">
      {post.commentCount}
      <span class="text-muted-foreground">replies </span>
      <!-- <span class="text-muted-foreground">
        {unreadComments.unreadCount > 0 ? `(${unreadComments.unreadCount} unread)` : ""}
      </span> -->
    </p>
    {#key post.commentCount}
      <p
        class="absolute inset-0 text-nowrap text-xs text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.commentCount}
      </p>
    {/key}
  </div>
</div>
