<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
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
  import { Array, Option } from "effect";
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
  const postSlug = $derived(post?.team?.slug);
  const decisionPost = $derived(decision?.post);
  const decisionSlug = $derived(decisionPost?.team?.slug);
  const decisionHref = $derived(
    decision && decisionSlug
      ? `${conversationPath({ postId: decision.postId, teamSlug: decisionSlug })}${formatDecisionPermalinkHash(decision.id)}`
      : undefined,
  );
  const contributors = $derived(
    Array.filterMap(decision?.participants ?? [], ({ member }) =>
      Option.map(Option.fromNullable(member), (known) => ({
        id: known.id,
        name: userDisplayName(known.user, "Someone"),
        imageUrl: mentions?.imageResolver(known.user?.image),
      })),
    ),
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
    authorName={actorDisplayName(post.author, m.circles_reference_unknown_author())}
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
{:else}
  <MentionCardSkeleton />
{/if}
