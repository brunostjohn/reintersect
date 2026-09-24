<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { cn } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post, ...props }: Props = $props();
</script>

<div {...props} class={cn("flex items-center gap-2", props.class)}>
  <AvatarWrapper
    sizes="32px"
    memberId={post.authorId}
    user={post.author?.user ?? null}
    class="size-8"
  />
  <div class="flex flex-col gap-1">
    <p class="text-sm font-medium leading-none tracking-tighter">
      {userDisplayName(post.author?.user)}
    </p>
    {#if post.author?.subtitle}
      <p class="text-xs leading-none tracking-tighter text-muted-foreground">
        {post.author?.subtitle}
      </p>
    {/if}
  </div>
</div>
