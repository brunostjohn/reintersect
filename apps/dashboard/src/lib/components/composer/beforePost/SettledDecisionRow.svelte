<script lang="ts">
  import type { SearchAnswerDecisionCitation } from "@reintersect/backend/schema";
  import type { DecisionRevisionState } from "$lib/components/teams/postView/types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { circlePath } from "@reintersect/effect/schema";
  import { DecisionMentionCard, getPostMentionDisplayLabel } from "@reintersect/tiptap-svelte";
  import { HoverCard, IsPhone, Skeleton, useTimestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { IdentityName } from "$lib/components/identity";
  import { useDecisionRevision } from "$lib/components/teams/postView/useDecisionRevision.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    citation: SearchAnswerDecisionCitation;
    onopen: () => void;
  }

  const { citation, onopen }: Props = $props();

  const isPhone = new IsPhone();
  const prefetchIntent = usePrefetchIntent();
  const postQuery = useZeroQuery(() =>
    queries.decisions.summaryForPost({ postId: citation.postId }),
  );

  let previewOpen = $state(false);

  const published = $derived(postQuery.current?.currentDecision);
  const decision = $derived(published?.id === citation.decisionId ? published : null);
  const resolvedOn = $derived(decision ? new Date(decision.createdAt) : null);
  const resolverName = $derived.by(() => {
    if (!decision) return null;
    if (decision.resolvedById === null) return m.circles_former_member();

    return userDisplayName(decision.resolvedBy?.user, "") || undefined;
  });
  const resolvedLabel = useTimestamp(() => ({ time: resolvedOn ?? new Date(), format: "date" }));
  const preview = useDecisionRevision(() => ({
    decisionId: citation.decisionId,
    postId: citation.postId,
    active: prefetchIntent.active || previewOpen,
  }));
  const revisionState = $derived(preview.state);
  usePostPrefetch(() => ({
    active: prefetchIntent.active || previewOpen,
    postId: citation.postId,
    teamId: postQuery.current?.teamId,
    includeAgentRuns: true,
    includeEntryData: true,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const openFromCard = () => {
    previewOpen = false;
    onopen();
    void goto(citation.permalink);
  };

  const asLinkTrigger = (triggerProps?: Record<string, unknown>) => ({
    ...triggerProps,
    role: undefined,
    "aria-haspopup": undefined,
    "aria-expanded": undefined,
    "aria-controls": undefined,
  });
</script>

{#snippet decisionRow(triggerProps?: Record<string, unknown>)}
  <a
    {...asLinkTrigger(triggerProps)}
    {@attach prefetchIntent.attach}
    href={citation.permalink}
    class="group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={onopen}
  >
    <Gavel class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate text-[13px] leading-snug text-foreground">
      {citation.title}
    </span>
    {#if resolvedOn && resolverName !== null}
      <span class="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
        <span class="hidden max-w-[8rem] truncate @md:block"
          ><IdentityName name={resolverName} /></span
        >
        <span class="hidden @md:block" aria-hidden="true">·</span>
        <time datetime={resolvedOn.toISOString()} title={resolvedOn.toLocaleString()}>
          {resolvedLabel.time}
        </time>
      </span>
    {/if}
    <ArrowUpRight
      class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      aria-hidden="true"
    />
  </a>
{/snippet}

{#snippet decisionCard(revision: Extract<DecisionRevisionState, { kind: "ready" }>)}
  {@const revised = revision.decision}
  {@const circle = revised.post?.team}
  <DecisionMentionCard
    circleName={circle?.name}
    circleEmoji={circle?.emoji}
    circleHref={circle?.slug ? circlePath({ teamSlug: circle.slug }) : undefined}
    parentTitle={getPostMentionDisplayLabel(revised.post?.title, m.common_labels_untitled_conversation())}
    title={revised.titleText}
    content={revised.document}
    createdAt={revised.createdAt}
    supersededAt={revision.supersededAt}
    status={revision.status}
    replyCount={revised.sourceRun?.commentCountAtResolve}
    contributors={revised.participants.map((participant) => ({
      id: participant.memberId,
      name: userDisplayName(participant.member?.user, "") || undefined,
      loading: !participant.member?.user,
      imageUrl: wrapApollo(participant.member?.user?.image),
      imageSrcset: buildAvatarSrcset({
        image: participant.member?.user?.image,
        imageTransformedAt: participant.member?.user?.imageTransformedAt,
      }),
    }))}
    onopen={openFromCard}
  />
{/snippet}

{#snippet decisionPreview()}
  {#if revisionState.kind === "ready"}
    {@render decisionCard(revisionState)}
  {:else if revisionState.kind === "error"}
    <div class="p-4 text-sm text-muted-foreground">{m.composer_before_post_preview_error()}</div>
  {:else if revisionState.kind === "unavailable"}
    <div class="p-4 text-sm text-muted-foreground">
      {m.composer_before_post_preview_unavailable()}
    </div>
  {:else}
    <div
      class="flex flex-col gap-3 p-4"
      role="status"
      aria-label={m.composer_before_post_preview_loading()}
    >
      <Skeleton class="h-3 w-20" />
      <Skeleton class="h-5 w-4/5" />
      <Skeleton class="h-12 w-full" />
      <Skeleton class="h-3 w-32" />
    </div>
  {/if}
{/snippet}

{#if isPhone.current}
  {@render decisionRow()}
{:else}
  <HoverCard.Root bind:open={previewOpen} openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render decisionRow(props)}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[440px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.composer_before_post_preview_label()}
    >
      {@render decisionPreview()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
