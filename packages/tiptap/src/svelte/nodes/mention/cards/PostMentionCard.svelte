<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { FacehashAvatar } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { contentToPlainText } from "#svelte/contentToPlainText.ts";

  interface Reaction {
    emoji: string;
  }

  interface Props {
    authorId?: string | null;
    authorName: string;
    authorImageUrl?: string;
    circleName?: string | null;
    circleEmoji?: string | null;
    createdAt?: number | string | null;
    title?: unknown;
    content?: unknown;
    fallbackTitle: string;
    commentCount?: number | null;
    reactions?: readonly Reaction[];
    onActivate: () => void;
  }

  const {
    authorId,
    authorName,
    authorImageUrl,
    circleName,
    circleEmoji,
    createdAt,
    title,
    content,
    fallbackTitle,
    commentCount = 0,
    reactions: postReactions = [],
    onActivate,
  }: Props = $props();
  const postTitle = $derived(
    title ? removeMarkdown(contentToPlainText(title as JSONContent, "title")) : fallbackTitle,
  );
  const excerpt = $derived(
    content ? removeMarkdown(contentToPlainText(content as JSONContent, "posts")) : "",
  );
  const MAX_VISIBLE_REACTIONS = 4;
  const reactions = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const reaction of postReactions) {
      counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([, a], [, b]) => b - a);
  });
  const visibleReactions = $derived(reactions.slice(0, MAX_VISIBLE_REACTIONS));
  const hiddenReactionCount = $derived(
    reactions.slice(MAX_VISIBLE_REACTIONS).reduce((total, [, count]) => total + count, 0),
  );
  const postAge = $derived.by(() => {
    if (!createdAt) return null;
    const elapsedMs = Math.max(0, Date.now() - new Date(createdAt).getTime());
    const hours = Math.floor(elapsedMs / 3_600_000);
    if (hours < 1) return `${Math.max(1, Math.floor(elapsedMs / 60_000))}m`;
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    return days < 7 ? `${days}d` : `${Math.floor(days / 7)}w`;
  });
</script>

<div class="space-y-2.5">
  <div class="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
    {#if authorId}
      <FacehashAvatar
        id={authorId}
        name={authorName}
        imageUrl={authorImageUrl}
        class="size-6 shrink-0"
      />
    {/if}
    <span class="min-w-0 truncate">{authorName}</span>
    {#if circleName}
      <span class="shrink-0 whitespace-nowrap">· {circleEmoji ?? ""} {circleName}</span>
    {/if}
    {#if postAge}
      <span class="shrink-0 whitespace-nowrap">· {postAge}</span>
    {/if}
  </div>
  <p class="line-clamp-2 text-sm font-semibold leading-snug">{postTitle}</p>
  {#if excerpt}
    <p class="text-muted-foreground line-clamp-2 text-xs leading-relaxed">{excerpt}</p>
  {/if}
  <div
    class="text-muted-foreground flex flex-nowrap items-center gap-2.5 text-xs whitespace-nowrap"
  >
    <span
      class="flex shrink-0 items-center gap-1"
      aria-label={`${commentCount} comments`}
      title={`${commentCount} comments`}
    >
      <MessagesSquare class="size-3.5" />
      {commentCount}
    </span>
    {#each visibleReactions as [ emoji, count ] (emoji)}
      <span class="shrink-0">{emoji} {count}</span>
    {/each}
    {#if hiddenReactionCount > 0}
      <span class="shrink-0">+{hiddenReactionCount}</span>
    {/if}
  </div>
  <button
    type="button"
    onclick={onActivate}
    class="flex h-8 w-full items-center justify-center rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
  >
    Open post
  </button>
</div>
