<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import { Avatar, cn } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post, ...props }: Props = $props();
</script>

<div {...props} class={cn("flex items-center gap-2", props.class)}>
  <Avatar.Root class="size-8">
    <Avatar.Image src={wrapApollo(post.author?.user?.image)} />
    <Avatar.Fallback class="text-xs">
      {post.author?.user?.firstName?.[0]}{post.author?.user?.lastName?.[0]}
    </Avatar.Fallback>
  </Avatar.Root>

  <p class="text-sm font-medium">
    {post.author?.user?.firstName}
    {post.author?.user?.lastName}
  </p>
</div>
