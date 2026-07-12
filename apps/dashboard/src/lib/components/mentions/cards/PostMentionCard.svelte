<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import removeMarkdown from "remove-markdown";
  import { page } from "$app/state";
  import { convertToMarkdown } from "$lib/markdownConvert";
  import { wrapApollo } from "$lib/utils";
  import MentionCardSkeleton from "./MentionCardSkeleton.svelte";

  interface Props {
    id: string;
    label: string;
  }

  const { id, label }: Props = $props();
  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: id }));
  const fallbackPostTitle = $derived(label.split(" > ").at(-1) ?? label);
  const authorName = $derived(
    [postQuery.current?.author?.user?.firstName, postQuery.current?.author?.user?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || "Unknown author",
  );
  const postTitle = $derived(
    postQuery.current?.title
      ? removeMarkdown(convertToMarkdown(postQuery.current.title as JSONContent, "title"))
      : fallbackPostTitle,
  );
  const excerpt = $derived(
    postQuery.current?.content
      ? removeMarkdown(convertToMarkdown(postQuery.current.content as JSONContent, "posts"))
      : "",
  );
  const MAX_VISIBLE_REACTIONS = 4;
  const reactions = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const reaction of postQuery.current?.reactions ?? []) {
      counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
    }
    return [...counts].sort(([, a], [, b]) => b - a);
  });
  const visibleReactions = $derived(reactions.slice(0, MAX_VISIBLE_REACTIONS));
  const hiddenReactionCount = $derived(
    reactions.slice(MAX_VISIBLE_REACTIONS).reduce((total, [, count]) => total + count, 0),
  );
  const isCurrentPost = $derived(
    page.route.id === "/(app)/circles/[slug]/conversation/[id]" && page.params.id === id,
  );
  const postAge = $derived.by(() => {
    if (!postQuery.current?.createdAt) return null;
    const elapsedMs = Math.max(0, Date.now() - new Date(postQuery.current.createdAt).getTime());
    const hours = Math.floor(elapsedMs / 3_600_000);
    if (hours < 1) return `${Math.max(1, Math.floor(elapsedMs / 60_000))}m`;
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    return days < 7 ? `${days}d` : `${Math.floor(days / 7)}w`;
  });
</script>

{#if postQuery.loading}
  <MentionCardSkeleton />
{:else}
  <div class="space-y-2.5">
    {#if postQuery.current}
      <div class="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
        {#if postQuery.current.author?.id}
          <FacehashAvatar
            id={postQuery.current.author.id}
            name={authorName}
            imageUrl={wrapApollo(postQuery.current.author.user?.image)}
            class="size-6"
          />
        {/if}
        <span class="truncate">{authorName}</span>
        {#if postQuery.current.team?.name}
          <span>· {postQuery.current.team.emoji ?? ""} {postQuery.current.team.name}</span>
        {/if}
        {#if postAge}
          <span>· {postAge}</span>
        {/if}
      </div>
      <p class="line-clamp-2 text-sm font-semibold leading-snug">{postTitle}</p>
      {#if excerpt}
        <p class="text-muted-foreground line-clamp-2 text-xs leading-relaxed">{excerpt}</p>
      {/if}
      <div
        class="text-muted-foreground flex flex-nowrap items-center gap-2.5 whitespace-nowrap text-xs"
      >
        <span
          class="flex shrink-0 items-center gap-1"
          aria-label={`${postQuery.current.commentCount ?? 0} comments`}
          title={`${postQuery.current.commentCount ?? 0} comments`}
        >
          <MessagesSquare class="size-3.5" />
          {postQuery.current.commentCount ?? 0}
        </span>
        {#each visibleReactions as [ emoji, count ] (emoji)}
          <span class="shrink-0">{emoji} {count}</span>
        {/each}
        {#if hiddenReactionCount > 0}
          <span class="shrink-0">+{hiddenReactionCount}</span>
        {/if}
      </div>
      {#if postQuery.current.team?.slug && !isCurrentPost}
        <a
          href={`/circles/${postQuery.current.team.slug}/conversation/${id}`}
          class="flex h-8 w-full items-center justify-center rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
          >Open post</a
        >
      {/if}
    {:else}
      <div class="flex min-w-0 items-center gap-2.5">
        <span
          class="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg"
        >
          <LockKeyhole class="size-3.5" />
        </span>
        <div class="min-w-0">
          <p class="truncate text-sm font-medium leading-tight">{fallbackPostTitle}</p>
          <p class="text-muted-foreground mt-1 text-xs leading-tight">
            Post unavailable or you don’t have access
          </p>
        </div>
      </div>
    {/if}
  </div>
{/if}
