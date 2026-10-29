<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema/externalReferences";
  import Video from "@lucide/svelte/icons/video";
  import { m } from "@reintersect/copy/messages";
  import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
  import { captureException } from "@sentry/svelte";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import {
    AgentConversationMentionCard,
    CircleMentionCard,
    DecisionMentionCard,
    MentionCardSkeleton,
    MentionErrorCard,
    PersonMentionCard,
    PostMentionCard,
    useCircleCardExtras,
  } from "#svelte/nodes/mention/cards/index.ts";
  import { conversationTitleLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import { callAnchorOfLink, callReferenceHeadline, callReferenceWhen } from "./callReference.ts";
  import { useReferenceDataAdapter } from "./dataAdapter";
  import ReintersectMessageMeta from "./ReintersectMessageMeta.svelte";
  import ReintersectStoryCard from "./ReintersectStoryCard.svelte";
  import { useCallReferenceAnchor } from "./useCallReferenceAnchor.svelte.ts";
  import { useReintersectReference } from "./useReintersectReference.svelte.ts";

  interface Props {
    reintersect: ReintersectReferenceDetails;
  }

  const { reintersect }: Props = $props();

  const data = useReferenceDataAdapter();
  const circleCard = useCircleCardExtras();
  const reference = useReintersectReference(() => reintersect);
  const id = $derived(reference.id);
  const status = $derived(reference.status);
  const post = $derived(reference.post);
  const decision = $derived(reference.decision);
  const conversation = $derived(reference.conversation);
  const message = $derived(reference.message);
  const call = $derived(reference.call);
  const story = $derived(reference.story);
  const person = $derived(reference.person);
  const circle = $derived(reference.circle);
  const callCircle = $derived(call?.circle);
  const callWhen = $derived(call ? callReferenceWhen(call) : undefined);
  const callHeadline = $derived(call ? callReferenceHeadline(call) : undefined);
  const anchorLine = useCallReferenceAnchor(() => ({
    call,
    anchor: callAnchorOfLink(reintersect.url),
  }));
  const decisionPost = $derived(decision?.post);
  const decisionHref = $derived(decision?.href);
  const contributors = $derived(
    Array.map(decision?.participants ?? [], ({ memberId, member }) => ({
      id: memberId,
      name: member?.name,
      loading: member?.name === undefined,
      imageUrl: member?.imageUrl,
    })),
  );

  const openDecision = () => {
    if (!decisionHref) return;
    void goto(decisionHref).catch(captureException);
  };
</script>

{#if status === "error"}
  <MentionErrorCard />
{:else if status === "private"}
  <p class="px-4 py-3.5 text-[13px] leading-[1.4] text-muted-foreground">
    {reference.privateLabel}
  </p>
{:else if post?.href}
  <PostMentionCard
    authorId={post.author?.id}
    authorName={post.author?.name}
    authorImageUrl={post.author?.imageUrl}
    authorImageSrcset={post.author?.imageSrcset}
    authorKind={post.author?.kind}
    circleName={post.circle?.name}
    circleEmoji={post.circle?.emoji}
    createdAt={post.createdAt}
    postTitle={conversationTitleLabel(post, REINTERSECT_REFERENCE_LABELS.post)}
    content={post.content}
    replyCount={post.replyCount}
    href={post.href}
    circleHref={post.circle?.href}
    authorHref={post.author?.href}
  />
{:else if message}
  <div class="flex min-w-0 flex-col gap-2.5 px-4 py-3.5" data-reintersect-message={message.id}>
    <ReintersectMessageMeta {message} />
    <a
      href={message.href}
      class="block rounded text-[13px] leading-[1.5] no-underline hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PreviewExcerpt content={message.content} />
    </a>
  </div>
{:else if decision}
  <DecisionMentionCard
    circleName={decisionPost?.circle?.name}
    circleEmoji={decisionPost?.circle?.emoji}
    circleHref={decisionPost?.circle?.href}
    parentTitle={conversationTitleLabel(decisionPost, REINTERSECT_REFERENCE_LABELS.post)}
    title={decision.titleText}
    content={decision.document}
    createdAt={decision.createdAt}
    status={decisionPost?.currentDecisionId === decision.id ? "current" : "superseded"}
    {contributors}
    onopen={openDecision}
  />
{:else if conversation}
  <AgentConversationMentionCard
    {id}
    title={conversation.title ?? REINTERSECT_REFERENCE_LABELS.agent}
    ownerName={conversation.ownerName || "someone"}
    messageCount={conversation.messageCount}
    lastMessageAt={conversation.lastMessageAt}
    href={conversation.href}
  />
{:else if call && callWhen}
  <div class="flex min-w-0 flex-col gap-2 px-4 pb-3.5 pt-3.5" data-reintersect-call={call.status}>
    <p class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <Video class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="shrink-0 font-medium">{m.editor_references_call_kind()}</span>
      {#if callCircle}
        <span class="shrink-0 select-none" aria-hidden="true">·</span>
        <span class="select-none text-[11px] leading-none" aria-hidden="true"
          >{callCircle.emoji ?? "#"}</span
        >
        <span class="min-w-0 truncate">{callCircle.name}</span>
      {/if}
    </p>
    <a
      href={call.href}
      class="-mx-1.5 -my-1 block rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
    >
      <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
        {reference.title}
      </p>
    </a>
    <p
      class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-muted-foreground"
    >
      {#if callWhen.live}
        <span class="inline-flex items-center gap-1.5">
          <span
            class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
            aria-hidden="true"
          ></span>
          {m.editor_references_call_live()}
        </span>
      {:else}
        {#if callWhen.date}
          <span class="whitespace-nowrap">{callWhen.date}</span>
        {/if}
        {#if callWhen.date && callWhen.duration}
          <span class="select-none" aria-hidden="true">·</span>
        {/if}
        {#if callWhen.duration}
          <span class="whitespace-nowrap">{callWhen.duration}</span>
        {/if}
      {/if}
    </p>
    {#if anchorLine.line}
      <p class="text-xs tabular-nums text-muted-foreground" data-reintersect-call-anchor>
        {anchorLine.line}
      </p>
    {/if}
    {#if callHeadline}
      <p class="line-clamp-3 text-[13px] leading-[1.5] text-foreground/85">{callHeadline}</p>
    {/if}
  </div>
{:else if story && reference.title}
  <ReintersectStoryCard {story} title={reference.title} />
{:else if person}
  <PersonMentionCard
    id={person.id}
    name={person.name}
    subtitle={person.subtitle}
    imageUrl={person.imageUrl}
    imageSrcset={person.imageSrcset}
    isSelf={person.id === data?.selfMemberId}
    href={person.href}
  />
{:else if circle && circleCard}
  <circleCard.card slug={circle.slug} />
{:else if circle}
  <CircleMentionCard
    name={circle.name}
    emoji={circle.emoji}
    description={circle.description}
    hasAccess={true}
    href={circle.href}
  />
{:else}
  <MentionCardSkeleton />
{/if}
