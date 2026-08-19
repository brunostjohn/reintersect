<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import FileText from "@lucide/svelte/icons/file-text";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import { conversationPath } from "@reintersect/effect/schema";
  import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch, useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import MentionCardSkeleton from "./cards/MentionCardSkeleton.svelte";
  import MentionErrorCard from "./cards/MentionErrorCard.svelte";
  import PostMentionCard from "./cards/PostMentionCard.svelte";
  import { getMentionDisplayLabel, getPostMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import { useMentionAdapter } from "./searchContext";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, label, serializedType, emoji, contextLabel, class: className }: Props = $props();

  const { imageResolver } = useMentionAdapter();
  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: id }));
  const post = $derived(postQuery.current);
  const _conversationPrefetch = usePrefetch(() => ({
    queries: post
      ? getInitialConversationEventPageQuery({ postId: id, teamId: post.teamId })
      : undefined,
  }));
  const circleEmoji = $derived(post?.team?.emoji ?? emoji ?? "#");
  const fallbackTitle = $derived(label.split(" > ").at(-1) ?? label);
  const displayLabel = $derived(getPostMentionDisplayLabel(post?.title, fallbackTitle));
  const circleLabel = $derived(getMentionDisplayLabel(post?.team?.name, contextLabel ?? ""));
  const authorName = $derived(
    [post?.author?.user?.firstName, post?.author?.user?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || "Unknown author",
  );
  const status = $derived.by<MentionStatus>(() => {
    if (postQuery.error) return "error";
    if (postQuery.notFound) return "unavailable";
    if (post?.team?.slug) return "available";
    return "loading";
  });
  const accessibleLabel = $derived(
    circleLabel ? `${circleLabel}, ${displayLabel}` : displayLabel,
  );

  const activate = () => {
    if (!post?.team?.slug) return;
    void goto(`${base}${conversationPath({ postId: id, teamSlug: post.team.slug })}`).catch(
      captureException,
    );
  };
</script>

<MentionShell
  {id}
  {label}
  {serializedType}
  typeLabel="Post"
  {accessibleLabel}
  {emoji}
  {contextLabel}
  {status}
  unavailableTitle="This post isn’t available to you"
  class={className}
  onActivate={activate}
>
  {#snippet chip()}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center bg-transparent text-[0.9em] leading-none"
      >{circleEmoji}</span
    >
    {#if circleLabel}
      <span class="max-w-40 shrink truncate no-underline decoration-transparent"
        >{circleLabel}</span
      >
      <ChevronRight class="text-muted-foreground size-3 shrink-0" aria-hidden="true" />
    {/if}
    <FileText class="size-3 shrink-0 opacity-75" aria-hidden="true" />
    <span class="truncate no-underline decoration-transparent">{displayLabel}</span>
  {/snippet}
  {#snippet details()}
    {#if status === "error"}
      <MentionErrorCard />
    {:else if post?.team?.slug}
      <PostMentionCard
        authorId={post.author?.id}
        {authorName}
        authorImageUrl={imageResolver(post.author?.user?.image)}
        circleName={circleLabel}
        circleEmoji={post.team.emoji}
        createdAt={post.createdAt}
        postTitle={displayLabel}
        content={post.content}
        commentCount={post.commentCount}
        reactions={post.reactions}
        onActivate={activate}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <div class="flex min-w-0 items-center gap-2.5">
        <span
          class="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg"
        >
          <LockKeyhole class="size-3.5" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="truncate text-sm font-medium leading-tight">{fallbackTitle}</p>
          <p class="text-muted-foreground mt-1 text-xs leading-tight">
            This post isn’t available to you
          </p>
        </div>
      </div>
    {/if}
  {/snippet}
</MentionShell>
