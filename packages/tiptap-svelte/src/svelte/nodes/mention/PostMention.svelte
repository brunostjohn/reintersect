<script lang="ts">
  import type { MentionDataAdapter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/svelte";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PostMentionCard,
  } from "./cards";
  import { mentionStatusOf } from "./dataAdapter";
  import { getMentionDisplayLabel, getPostMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import PostMentionChip from "./PostMentionChip.svelte";

  interface Props {
    data: MentionDataAdapter;
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const {
    data,
    id,
    label,
    serializedType,
    emoji,
    contextLabel,
    class: className,
  }: Props = $props();

  const adapter = untrack(() => data);
  const postQuery = adapter.usePost(() => ({ id }));
  const post = $derived(postQuery.current);
  let detailsActive = $state(false);
  const circleEmoji = $derived(post?.circle?.emoji ?? emoji ?? "#");
  const fallbackTitle = $derived(label.split(" > ").at(-1) ?? label);
  const displayLabel = $derived(getPostMentionDisplayLabel(post?.title, fallbackTitle));
  const circleLabel = $derived(getMentionDisplayLabel(post?.circle?.name, contextLabel ?? ""));
  const authorName = $derived(post?.author?.name);
  const status = $derived(mentionStatusOf(postQuery, (found) => found.href !== undefined));
  const accessibleLabel = $derived(circleLabel ? `${circleLabel}, ${displayLabel}` : displayLabel);
  const href = $derived(post?.href);

  useNavigationPrefetch(() =>
    detailsActive && post?.circle && href
      ? { kind: "post", id, teamId: post.circle.id, href }
      : undefined,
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
  typeLabel={m.mentions_type_post()}
  {accessibleLabel}
  {emoji}
  {contextLabel}
  {status}
  unavailableTitle={m.mentions_post_unavailable_title()}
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
    {:else if post?.href}
      <PostMentionCard
        authorId={post.author?.id}
        {authorName}
        authorImageUrl={post.author?.imageUrl}
        authorImageSrcset={post.author?.imageSrcset}
        authorKind={post.author?.kind}
        circleName={circleLabel}
        circleEmoji={post.circle?.emoji}
        createdAt={post.createdAt}
        postTitle={displayLabel}
        content={post.content}
        replyCount={post.replyCount}
        href={post.href}
        circleHref={post.circle?.href}
        authorHref={post.author?.href}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <MentionUnavailableCard label={m.circles_reference_post_unavailable()} />
    {/if}
  {/snippet}
</MentionShell>
