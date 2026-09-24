<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { circlePath, conversationPath, personPath } from "@reintersect/effect/schema";
  import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch, useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PostMentionCard,
  } from "./cards";
  import { getMentionDisplayLabel, getPostMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import PostMentionChip from "./PostMentionChip.svelte";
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

  const { imageResolver, imageSrcsetResolver } = useMentionAdapter();
  const postQuery = useZeroQuery(() => queries.posts.reference({ postId: id }));
  const post = $derived(postQuery.current);
  let detailsActive = $state(false);
  const _postPrefetch = usePrefetch(() => ({
    queries: detailsActive && post ? queries.posts.thisPost({ postId: id }) : undefined,
    ttl: "2m",
  }));
  const _conversationPrefetch = usePrefetch(() => ({
    queries:
      detailsActive && post
        ? getInitialConversationEventPageQuery({ postId: id, teamId: post.teamId })
        : undefined,
    ttl: "2m",
  }));
  const circleEmoji = $derived(post?.team?.emoji ?? emoji ?? "#");
  const fallbackTitle = $derived(label.split(" > ").at(-1) ?? label);
  const displayLabel = $derived(getPostMentionDisplayLabel(post?.title, fallbackTitle));
  const circleLabel = $derived(getMentionDisplayLabel(post?.team?.name, contextLabel ?? ""));
  const authorName = $derived(userDisplayName(post?.author?.user, "Unknown author"));
  const authorImageSrcset = $derived(
    post?.author?.user ? imageSrcsetResolver?.(post.author.user) : undefined,
  );
  const status = $derived.by<MentionStatus>(() => {
    if (postQuery.error) return "error";
    if (postQuery.notFound) return "unavailable";
    if (post?.team?.slug) return "available";
    return "loading";
  });
  const accessibleLabel = $derived(circleLabel ? `${circleLabel}, ${displayLabel}` : displayLabel);
  const href = $derived(
    post?.team?.slug ? conversationPath({ postId: id, teamSlug: post.team.slug }) : undefined,
  );
  const circleHref = $derived(
    post?.team?.slug ? circlePath({ teamSlug: post.team.slug }) : undefined,
  );
  const authorHref = $derived(
    post?.author?.id ? personPath({ personId: post.author.id }) : undefined,
  );

  const activate = () => {
    if (!href) return;
    void goto(href).catch(captureException);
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
  detailsClass="w-[440px]"
  {href}
  onActivate={activate}
  onDetailsActiveChange={(active) => (detailsActive = active)}
>
  {#snippet chip()}
    <PostMentionChip emoji={circleEmoji} title={displayLabel} {accessibleLabel} />
  {/snippet}
  {#snippet details()}
    {#if status === "error"}
      <MentionErrorCard />
    {:else if post?.team?.slug}
      <PostMentionCard
        authorId={post.author?.id}
        {authorName}
        authorImageUrl={imageResolver(post.author?.user?.image)}
        {authorImageSrcset}
        circleName={circleLabel}
        circleEmoji={post.team.emoji}
        createdAt={post.createdAt}
        postTitle={displayLabel}
        content={post.content}
        replyCount={post.commentCount}
        {href}
        {circleHref}
        {authorHref}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <MentionUnavailableCard label="Post unavailable" />
    {/if}
  {/snippet}
</MentionShell>
