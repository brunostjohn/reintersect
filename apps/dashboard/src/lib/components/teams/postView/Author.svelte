<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post, ...props }: Props = $props();
</script>

<div {...props} class={cn("flex items-center gap-2", props.class)}>
  <AvatarWrapper memberId={post.authorId} class="size-8" />

  <p class="text-sm font-medium">
    {post.author?.user?.firstName}
    {post.author?.user?.lastName}
  </p>
</div>
