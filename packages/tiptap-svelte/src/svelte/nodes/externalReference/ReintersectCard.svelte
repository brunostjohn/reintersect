<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import Video from "@lucide/svelte/icons/video";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName, userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    agentConversationPath,
    circlePath,
    conversationPath,
    formatDecisionPermalinkHash,
    personPath,
    REINTERSECT_REFERENCE_LABELS,
  } from "@reintersect/effect/schema";
  import { captureException } from "@sentry/svelte";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import {
    AgentConversationMentionCard,
    DecisionMentionCard,
    MentionCardSkeleton,
    MentionErrorCard,
    PostMentionCard,
  } from "#svelte/nodes/mention/cards/index.ts";
  import { getPostMentionDisplayLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import {
    callAnchorOfLink,
    callReferenceHeadline,
    callReferenceHref,
    callReferenceWhen,
  } from "./callReference.ts";
  import { useCallReferenceAnchor } from "./useCallReferenceAnchor.svelte.ts";
  import { useReintersectReference } from "./useReintersectReference.svelte.ts";

  interface Props {
    reintersect: ReintersectReferenceDetails;
  }

  const { reintersect }: Props = $props();

  const mentions = useOptionalMentionAdapter();
  const reference = useReintersectReference(() => reintersect);
  const id = $derived(reference.id);
  const status = $derived(reference.status);
  const post = $derived(reference.post);
  const decision = $derived(reference.decision);
  const conversation = $derived(reference.conversation);
  const call = $derived(reference.call);
  const callTeam = $derived(call?.team);
  const callWhen = $derived(call ? callReferenceWhen(call) : undefined);
  const callHeadline = $derived(call ? callReferenceHeadline(call) : undefined);
  const callAnchor = $derived(callAnchorOfLink(reintersect.url));
  const anchorLine = useCallReferenceAnchor(() => ({ call, anchor: callAnchor }));
  const callHref = $derived(
    call && callTeam
      ? callReferenceHref({
          callId: id,
          postId: call.postId,
          status: call.status,
          teamSlug: callTeam.slug,
          anchor: callAnchor,
        })
      : undefined,
  );
  const postSlug = $derived(post?.team?.slug);
  const decisionPost = $derived(decision?.post);
  const decisionSlug = $derived(decisionPost?.team?.slug);
  const decisionHref = $derived(
    decision && decisionSlug
      ? `${conversationPath({ postId: decision.postId, teamSlug: decisionSlug })}${formatDecisionPermalinkHash(decision.id)}`
      : undefined,
  );
  const contributors = $derived(
    Array.map(decision?.participants ?? [], (participant) => ({
      id: participant.memberId,
      name: userDisplayName(participant.member?.user, "") || undefined,
      loading: !participant.member?.user,
      imageUrl: mentions?.imageResolver(participant.member?.user?.image),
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
    {m.editor_references_reintersect_private({ noun: reference.noun })}
  </p>
{:else if post && postSlug}
  <PostMentionCard
    authorId={post.author?.id}
    authorName={actorDisplayName(post.author, "") || undefined}
    authorImageUrl={mentions
      ? actorImageUrl(post.author, {
          imageResolver: mentions.imageResolver,
          toolkitLogoResolver: mentions.toolkitLogoResolver,
        })
      : undefined}
    authorImageSrcset={post.author?.member?.user
      ? mentions?.imageSrcsetResolver?.(post.author.member.user)
      : undefined}
    authorIsApp={post.author?.kind === "app"}
    authorIsAgent={post.author?.kind === "agent"}
    circleName={post.team?.name}
    circleEmoji={post.team?.emoji}
    createdAt={post.createdAt}
    postTitle={getPostMentionDisplayLabel(post.title, REINTERSECT_REFERENCE_LABELS.post)}
    content={post.content}
    replyCount={post.commentCount}
    href={conversationPath({ postId: id, teamSlug: postSlug })}
    circleHref={circlePath({ teamSlug: postSlug })}
    authorHref={post.author?.kind === "member" ? personPath({ personId: post.author.id }) : undefined}
  />
{:else if decision}
  <DecisionMentionCard
    circleName={decisionPost?.team?.name}
    circleEmoji={decisionPost?.team?.emoji}
    circleHref={decisionSlug ? circlePath({ teamSlug: decisionSlug }) : undefined}
    parentTitle={getPostMentionDisplayLabel(decisionPost?.title, REINTERSECT_REFERENCE_LABELS.post)}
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
    ownerName={userDisplayName(conversation.member?.user, "someone")}
    messageCount={conversation.messageCount}
    lastMessageAt={conversation.lastMessageAt}
    href={agentConversationPath({ conversationId: id })}
  />
{:else if call && callWhen}
  <div class="flex min-w-0 flex-col gap-2 px-4 pb-3.5 pt-3.5" data-reintersect-call={call.status}>
    <p class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <Video class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="shrink-0 font-medium">{m.editor_references_call_kind()}</span>
      {#if callTeam}
        <span class="shrink-0 select-none" aria-hidden="true">·</span>
        <span class="select-none text-[11px] leading-none" aria-hidden="true"
          >{callTeam.emoji ?? "#"}</span
        >
        <span class="min-w-0 truncate">{callTeam.name}</span>
      {/if}
    </p>
    <a
      href={callHref}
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
{:else}
  <MentionCardSkeleton />
{/if}
