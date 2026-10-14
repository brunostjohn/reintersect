<script lang="ts">
  import type { ConversationEvent } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { decodeUlidTime } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { circlePath } from "@reintersect/effect/schema";
  import { conversationTitleLabel, DecisionMentionCard } from "@reintersect/tiptap-svelte";
  import { HoverCard, Skeleton, useIsPhone, useTimestamp } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { useZero } from "$lib/components/zero";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { wrapApollo } from "$lib/utils";
  import DecisionViewer from "./DecisionViewer.svelte";
  import PersonReference from "./PersonReference.svelte";
  import { useDecisionRevision } from "./useDecisionRevision.svelte";

  interface Props {
    event: ConversationEvent;
    teamId: string;
    live?: boolean;
    open?: boolean;
    formatTime?: (at: Date) => string;
  }

  let { event, teamId, live = false, open = $bindable(false), formatTime }: Props = $props();

  const z = useZero();
  const isPhone = useIsPhone();
  const prefetchIntent = usePrefetchIntent();
  const eventLabel = $derived(
    event.kind === "postDecisionUpdated"
      ? m.circles_event_updated_decision()
      : m.circles_event_resolved_conversation(),
  );
  const decisionId = $derived(event.decisionId ?? null);
  let previewOpen = $state(false);
  let selectedDecisionId = $state<string | null>(null);

  const preview = useDecisionRevision(() => ({
    decisionId,
    postId: event.rootPostId,
    active: !open && (prefetchIntent.active || previewOpen),
  }));
  const revisionState = $derived(preview.state);
  const actorName = $derived.by(() => {
    if (event.actorMemberId === null) {
      return userDisplayName(event.actorMember?.user, m.circles_former_member_sentence_start());
    }

    if (event.actorMemberId === z.context?.memberId) return m.common_labels_you();

    return userDisplayName(event.actorMember?.user, "") || undefined;
  });
  const eventDate = $derived(new Date(decodeUlidTime(event.id)));
  const compactTime = useTimestamp(() => ({ time: eventDate, live, format: "compact" }));
  const dateTime = useTimestamp(() => ({ time: eventDate, live: false, format: "date" }));
  const eventTimeLabel = $derived.by(() => {
    if (formatTime) return formatTime(eventDate);

    const compact = compactTime.time;
    if (compact === undefined) return "";
    if (compact === "now") return m.common_time_just_now();
    if (compact.endsWith("y")) return dateTime.time ?? "";
    return m.circles_event_time_ago({ time: compact });
  });
  const openDecision = (id: string | null) => {
    selectedDecisionId = id;
    previewOpen = false;
    open = true;
  };
  const openDetails = () => openDecision(decisionId);

  const triggerClass =
    "relative inline-flex min-w-0 shrink-[0.25] border-0 bg-transparent p-0 text-inherit no-underline transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
</script>

<p class="flex min-w-0 items-center gap-1">
  {#if event.actorMemberId !== null}
    <PersonReference
      memberId={event.actorMemberId}
      name={actorName}
      user={event.actorMember?.user ?? null}
      class="min-w-0 [&>span:last-child]:-my-1 [&>span:last-child]:truncate [&>span:last-child]:py-1"
    />
  {:else}
    <span class="-my-1 min-w-0 truncate py-1">{actorName}</span>
  {/if}
  {#if decisionId === null}
    <span>{eventLabel}</span>
  {:else if isPhone.current}
    <button
      {@attach prefetchIntent.attach}
      type="button"
      class={triggerClass}
      aria-label={m.circles_event_view_decision()}
      aria-haspopup="dialog"
      aria-expanded={open}
      onclick={openDetails}
    >
      <span class="-my-1 truncate py-1">{eventLabel}</span>
    </button>
  {:else}
    <HoverCard.Root bind:open={previewOpen} openDelay={700} closeDelay={120}>
      <HoverCard.Trigger>
        {#snippet child({ props })}
          <button
            {...props}
            {@attach prefetchIntent.attach}
            type="button"
            class={triggerClass}
            aria-label={m.circles_event_view_decision()}
            aria-haspopup="dialog"
            aria-expanded={open}
            onclick={openDetails}
          >
            <span class="-my-1 truncate py-1">{eventLabel}</span>
          </button>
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
</p>
<span
  class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums"
  title={eventDate.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
>
  <span>·</span>
  <span>{eventTimeLabel}</span>
</span>

<DecisionViewer
  decisionId={selectedDecisionId ?? decisionId}
  postId={event.rootPostId}
  {teamId}
  bind:open
  onselect={openDecision}
/>

{#snippet decisionPreview()}
  {#if revisionState.kind === "error"}
    <div class="p-4 text-sm text-muted-foreground">{m.composer_before_post_preview_error()}</div>
  {:else if revisionState.kind === "ready"}
    {@const decision = revisionState.decision}
    {@const circle = decision.post?.team}
    {@const currentDecisionId = revisionState.currentDecisionId}
    <DecisionMentionCard
      circleName={circle?.name}
      circleEmoji={circle?.emoji}
      circleHref={circle?.slug ? circlePath({ teamSlug: circle.slug }) : undefined}
      parentTitle={conversationTitleLabel(decision.post, m.common_labels_untitled_conversation())}
      title={decision.titleText}
      content={decision.document}
      createdAt={decision.createdAt}
      supersededAt={revisionState.supersededAt}
      status={revisionState.status}
      replyCount={decision.sourceRun?.commentCountAtResolve}
      contributors={decision.participants.map((participant) => ({
        id: participant.memberId,
        name: userDisplayName(participant.member?.user, "") || undefined,
        loading: !participant.member?.user,
        imageUrl: wrapApollo(participant.member?.user?.image),
        imageSrcset: buildAvatarSrcset({
          image: participant.member?.user?.image,
          imageTransformedAt: participant.member?.user?.imageTransformedAt,
        }),
      }))}
      currentResolverName={decision.post?.currentDecision?.resolvedBy?.user?.firstName ?? undefined}
      onopen={openDetails}
      oncurrent={currentDecisionId ? () => openDecision(currentDecisionId) : undefined}
    />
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

<style>
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
</style>
