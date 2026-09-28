<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn, Skeleton } from "@reintersect/ui";
  import { ActorAvatar, AppChip } from "$lib/components/identity";
  import { actorIdentity } from "$lib/identity/actorIdentity";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug, ...props }: Props = $props();

  const author = $derived(actorIdentity(post.author, { fallbackId: post.authorId, teamSlug }));
</script>

<div {...props} class={cn("flex items-center gap-2", props.class)}>
  <ActorAvatar identity={author} sizes="32px" class="size-8" />
  <div class="flex flex-col gap-1">
    <p class="flex items-center gap-1.5 text-sm font-medium leading-none tracking-tighter">
      {#if author.name}
        {author.name}
      {:else}
        <Skeleton tag="span" class="inline-block h-[1em] w-24" aria-hidden="true" />
      {/if}
      {#if author.kind === "app"}
        <AppChip />
      {/if}
    </p>
    {#if author.subtitle}
      <p class="text-xs leading-none tracking-tighter text-muted-foreground">
        {author.subtitle}
      </p>
    {/if}
  </div>
</div>
