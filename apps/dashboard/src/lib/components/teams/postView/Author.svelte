<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Avatar, cn } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<ThisPostResult>;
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
