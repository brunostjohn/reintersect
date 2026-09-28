<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { circlePath, conversationPath, personPath, replyPath } from "@reintersect/effect/schema";
  import {
    getMentionDisplayLabel,
    getPostMentionDisplayLabel,
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PostMentionCard,
    ReplyMentionCard,
  } from "@reintersect/tiptap-svelte";
  import { cn, Drawer, HoverCard, useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { actorIdentity, appAvatarUrl } from "$lib/identity/actorIdentity";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { toolkitLogoUrl, wrapApollo } from "$lib/utils";

  interface SourceComment {
    id: string;
    repliesToId: string | null;
    content: unknown;
    createdAt: number;
    authorId: string;
    authorName: string;
    authorImageUrl: string | undefined;
    authorImageSrcset: string | undefined;
    authorIsApp: boolean;
    authorIsAgent: boolean;
  }

  interface Props {
    postId: string;
    fallbackTitle: string;
    sourceComment?: SourceComment | null;
    class?: string;
  }

  const { postId, fallbackTitle, sourceComment = null, class: className }: Props = $props();

  const isPhone = useIsPhone();
  const prefetchIntent = usePrefetchIntent();
  let open = $state(false);
  const postQuery = useZeroQuery(() => queries.posts.reference({ postId }));
  const post = $derived(postQuery.current);
  usePostPrefetch(() => ({
    active: (prefetchIntent.active || open) && post !== undefined,
    postId,
    teamId: post?.teamId,
    replyId: sourceComment?.id,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const title = $derived(getPostMentionDisplayLabel(post?.title, fallbackTitle));
  const circleLabel = $derived(getMentionDisplayLabel(post?.team?.name, ""));
  const author = $derived(
    post?.author
      ? actorIdentity(post.author, { fallbackId: post.authorId, teamSlug: post.team?.slug })
      : null,
  );
  const authorName = $derived(author?.name ?? m.circles_reference_unknown_author());
  const authorImageUrl = $derived.by(() => {
    if (author?.kind === "member") return wrapApollo(author.user?.image);
    if (author?.kind === "app") return appAvatarUrl(author.avatar, toolkitLogoUrl);
    if (author?.kind === "imported") return appAvatarUrl(author.avatar, toolkitLogoUrl);
    return undefined;
  });
  const authorImageSrcset = $derived(
    author?.kind === "member"
      ? buildAvatarSrcset({
          image: author.user?.image,
          imageTransformedAt: author.user?.imageTransformedAt,
        })
      : undefined,
  );
  const href = $derived.by(() => {
    if (!post?.team?.slug) return undefined;
    if (sourceComment === null) {
      return conversationPath({ postId, teamSlug: post.team.slug });
    }
    return replyPath({
      parentReplyId: sourceComment.repliesToId,
      postId,
      replyId: sourceComment.id,
      teamSlug: post.team.slug,
    });
  });
  const circleHref = $derived(
    post?.team?.slug ? circlePath({ teamSlug: post.team.slug }) : undefined,
  );
</script>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(_trigger)}
        {@render referenceTrigger(_trigger.props, true)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[85dvh] overflow-clip">
      <Drawer.Title class="sr-only">{m.circles_reference_details({ name: title })}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        {@render referenceTrigger(_trigger.props, false)}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.circles_reference_details({ name: title })}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}

{#snippet referenceTrigger(rawTriggerProps: Record<string, unknown>, mobile: boolean)}
  {@const {
    role: _role,
    "aria-haspopup": _ariaHaspopup,
    "aria-expanded": _ariaExpanded,
    ...triggerProps
  } = rawTriggerProps}
  {@const triggerClass = cn(
    "inline-flex min-w-0 max-w-full items-center whitespace-nowrap border-0 bg-transparent p-0 text-inherit no-underline transition-colors duration-150 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    className,
  )}
  {#if mobile}
    <button
      {...triggerProps}
      {@attach prefetchIntent.attach}
      type="button"
      class={triggerClass}
      aria-label={circleLabel ? `${circleLabel}, ${title}` : title}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      {@render referenceLabel()}
    </button>
  {:else}
    <a
      {...triggerProps}
      {@attach prefetchIntent.attach}
      {href}
      draggable="false"
      class={triggerClass}
      aria-label={circleLabel ? `${circleLabel}, ${title}` : title}
    >
      {@render referenceLabel()}
    </a>
  {/if}
{/snippet}

{#snippet referenceLabel()}
  <span class="mr-[3px] inline-block w-[1.2em] shrink-0 select-none text-center"
    >{post?.team?.emoji ?? "#"}</span
  ><span class="min-w-0 truncate">{title}</span>
{/snippet}

{#snippet details()}
  {#if postQuery.error}
    <MentionErrorCard />
  {:else if sourceComment !== null && post?.team?.slug}
    <ReplyMentionCard
      circleName={circleLabel}
      circleEmoji={post.team.emoji}
      createdAt={sourceComment.createdAt}
      parentTitle={title}
      content={sourceComment.content}
      authorId={sourceComment.authorId}
      authorName={sourceComment.authorName}
      authorImageUrl={sourceComment.authorImageUrl}
      authorImageSrcset={sourceComment.authorImageSrcset}
      authorIsApp={sourceComment.authorIsApp}
      authorIsAgent={sourceComment.authorIsAgent}
      {href}
      {circleHref}
      authorHref={sourceComment.authorIsApp || sourceComment.authorIsAgent
        ? undefined
        : personPath({ personId: sourceComment.authorId })}
    />
  {:else if post?.team?.slug}
    <PostMentionCard
      authorId={post.author?.id}
      {authorName}
      {authorImageUrl}
      {authorImageSrcset}
      authorIsApp={author?.kind === "app"}
      circleName={circleLabel}
      circleEmoji={post.team.emoji}
      createdAt={post.createdAt}
      postTitle={title}
      content={post.content}
      replyCount={post.commentCount}
      {href}
      {circleHref}
      authorHref={author?.kind === "member" ? author.href : undefined}
    />
  {:else if postQuery.notFound}
    <MentionUnavailableCard label={m.circles_reference_post_unavailable()} />
  {:else}
    <MentionCardSkeleton />
  {/if}
{/snippet}
