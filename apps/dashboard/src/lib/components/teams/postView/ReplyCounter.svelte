<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Avatar } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { fly } from "svelte/transition";
  import { eq, PostRPCClient } from "$lib/effect";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post }: Props = $props();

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
  class="flex max-h-9 min-h-9 w-fit shrink-0 basis-auto items-center gap-1.5 border-muted-foreground/20"
>
  <div class="flex items-center -space-x-2">
    {#if highCommentersQuery.data}
      {#each highCommentersQuery.data as commenter (commenter.authorId)}
        <Avatar.Root class="size-4">
          <Avatar.Image src={wrapApollo(commenter.image)} alt={commenter.firstName} />
          <Avatar.Fallback class="text-[0.4rem]">
            {commenter.firstName?.[0]}{commenter.lastName?.[0]}
          </Avatar.Fallback>
        </Avatar.Root>
      {/each}
    {/if}
  </div>
  <div class="relative">
    <p class="text-sm text-transparent">
      {post.commentCount} <span class="text-muted-foreground">replies</span>
    </p>
    {#key post.commentCount}
      <p
        class="absolute inset-0 text-nowrap text-sm text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.commentCount}
      </p>
    {/key}
  </div>
</div>
