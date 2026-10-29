<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PaneIntent } from "$lib/components/circleChat/chat/paneIntent";
  import type { PanePlacement } from "./ConversationPaneLayout.svelte";
  import { m } from "@reintersect/copy/messages";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import {
    CIRCLE_CHAT_PANE_PAGE_SIZE,
    getCircleChatPaneEventsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { cardDetail } from "$lib/components/circleChat/cardRows";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import RelatedCardReader from "$lib/components/circleChat/chat/RelatedCardReader.svelte";
  import { pendingLineDeadline } from "$lib/components/circleChat/linePending";
  import ChatSelectionHost from "$lib/components/circleChat/quotes/ChatSelectionHost.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, usePermalinkHash, usePostPresence } from "$lib/hooks";
  import { ExpiryClock } from "$lib/presence/customStatus.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import PaneComposer from "./PaneComposer.svelte";
  import PaneEventList from "./PaneEventList.svelte";
  import PaneHeader from "./PaneHeader.svelte";
  import PaneUnavailable from "./PaneUnavailable.svelte";
  import { PaneMemoTopics } from "./paneMemoTopics.svelte";
  import { paneAgreement, paneDecision, paneDecisionBody, paneOpening } from "./paneRows";
  import { PaneSettled } from "./paneSettled.svelte";
  import { paneLoadState } from "./paneState";

  interface Props {
    teamId: string;
    teamSlug: string;
    postId: string;
    circleName: string;
    circleEmoji?: string | null;
    placement: PanePlacement;
    now?: number;
    onclose: () => void;
    onopen: (postId: string) => void;
    onredirect: (postId: string) => void;
    onjump: (messageId: string) => void;
    onunavailable?: () => void;
    paneIntent?: PaneIntent;
    reason?: Snippet;
    actions?: Snippet;
    leading?: Snippet;
    closable?: boolean;
    composerAutofocus?: boolean;
  }

  const {
    teamId,
    teamSlug,
    postId,
    circleName,
    circleEmoji = null,
    placement,
    now,
    onclose,
    onopen,
    onredirect,
    onjump,
    onunavailable,
    paneIntent,
    reason,
    actions,
    leading,
    closable,
    composerAutofocus,
  }: Props = $props();

  const auth = useAuthContext();
  const circleWritable = useCircleWritable();
  provideChatInteraction({
    teamId: () => teamId,
    teamSlug: () => teamSlug,
    postId: () => postId,
    onOpenConversation: (id) => onopen(id),
    paneIntent: () => paneIntent,
  });

  const settled = new PaneSettled();
  const permalink = usePermalinkHash(() => "reply");
  const cardQuery = useZeroQuery(() => queries.circleChat.card({ teamId, postId }));
  const firstPage = useZeroQuery(
    () =>
      permalink.id !== null
        ? undefined
        : getCircleChatPaneEventsPageQuery({
            teamId,
            postId,
            dir: "backward",
            limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
            start: null,
          }),
    { ttl: "1m" },
  );
  const storySources = useZeroQuery(() => queries.stories.forConversation({ postId }));
  const liveCard = $derived(
    !cardQuery.stale && cardQuery.current?.id === postId ? cardQuery.current : undefined,
  );
  const cardWarm = untrack(() => liveCard !== undefined);
  const eventsReady = $derived(firstPage.complete || firstPage.error !== undefined);
  const eventsWarm = untrack(() => permalink.id !== null || eventsReady);
  const topics = new PaneMemoTopics({
    firstEvents: () => firstPage.current ?? [],
    landed: () => permalink.id !== null || eventsReady || (firstPage.current?.length ?? 0) > 0,
  });
  const cold = !(cardWarm && eventsWarm);
  const cardRow = $derived(!cardWarm && settled.sliding ? undefined : liveCard);
  const storiesSettled = $derived(
    !storySources.stale &&
      (storySources.complete ||
        storySources.incompleteWithData ||
        storySources.error !== undefined),
  );
  const shellReady = $derived(cold ? settled.current : settled.framed);
  const secondaryReady = $derived(shellReady && (storiesSettled || settled.current));
  const cardSettled = $derived(
    !cardQuery.stale && (cardQuery.complete || cardQuery.error !== undefined),
  );
  const cardMissing = $derived(cardSettled && liveCard === undefined);
  const postQuery = useZeroQuery(() =>
    cardMissing ? queries.posts.reference({ postId }) : undefined,
  );
  const postRow = $derived(
    !postQuery.stale && postQuery.current?.id === postId ? postQuery.current : undefined,
  );

  const loadState = $derived(
    paneLoadState({
      postId,
      card: { value: liveCard, settled: cardSettled, failed: cardQuery.error !== undefined },
      post: {
        value: postRow,
        settled: !postQuery.stale && (postQuery.complete || postQuery.error !== undefined),
        failed: postQuery.error !== undefined,
      },
    }),
  );
  const unavailable = $derived(loadState.kind === "missing" || loadState.kind === "error");
  const quiet = untrack(() => onunavailable !== undefined);
  const lineClock = new ExpiryClock(() => [
    cardRow === undefined ? null : pendingLineDeadline(cardRow),
  ]);
  const context = $derived({ viewerId: auth.memberId, teamSlug });
  const detail = $derived(
    cardRow === undefined
      ? undefined
      : cardDetail(cardRow, { ...context, now: now ?? lineClock.now }),
  );
  const opening = $derived(paneOpening(cardRow?.post, context));
  const decision = $derived(paneDecision(cardRow?.post));
  const decisionBody = $derived(paneDecisionBody(cardRow?.post));
  const agreement = $derived(paneAgreement(cardRow));

  let composer = $state<ReturnType<typeof PaneComposer>>();

  export const focusComposer = () => composer?.focus();

  useAppStartupReady(() => loadState.kind !== "loading", "circleChat.pane");
  useNotificationRead(() => (settled.current ? NotificationKeys.post(postId) : undefined));
  usePostPresence(() => postId, { viewing: true });

  const retry = () => {
    cardQuery.refetch();
    postQuery.refetch();
  };

  $effect(() => {
    if (loadState.kind !== "merged") return;

    const target = loadState.postId;

    untrack(() => onredirect(target));
  });

  $effect(() => {
    if (unavailable && quiet) untrack(() => onunavailable?.());
  });
</script>

{#each topics.relatedIds as relatedId (relatedId)}
  <RelatedCardReader reads={topics.reads} postId={relatedId} {context} />
{/each}

<section
  class="flex h-full min-h-0 w-full min-w-0 flex-col bg-background"
  aria-label={detail?.card.title ?? m.circle_chat_pane_label()}
  data-circle-pane={postId}
  data-circle-pane-state={loadState.kind}
  data-pane-sliding={settled.sliding ? "" : undefined}
>
  {#if (loadState.kind === "missing" || loadState.kind === "error") && !quiet}
    <PaneUnavailable kind={loadState.kind} onretry={retry} {onclose} />
  {:else}
    <PaneHeader
      card={detail?.card ?? null}
      history={detail?.history}
      {agreement}
      {decision}
      {postId}
      {teamId}
      {teamSlug}
      {placement}
      {onclose}
      {onjump}
      {reason}
      {actions}
      {leading}
      {closable}
      ready={secondaryReady}
      settled={settled.current}
      sliding={settled.sliding}
    >
      {#snippet children(top, bar, paneTop)}
        <div class="relative min-h-0 flex-1">
          {#if loadState.kind === "merged"}
            {@render top()}
          {:else}
            <ChatSelectionHost>
              <PaneEventList
                {teamId}
                {teamSlug}
                {postId}
                history={detail?.history ?? []}
                {opening}
                decision={decisionBody}
                {agreement}
                knownNonEmpty={(detail?.card.messageCount ?? 0) > 0}
                {eventsWarm}
                {eventsReady}
                hold={(!eventsWarm && settled.sliding) || topics.holding}
                {topics}
                ready={secondaryReady}
                {now}
                {top}
                {bar}
                {paneTop}
                {onjump}
              />
            </ChatSelectionHost>
          {/if}
        </div>
      {/snippet}
    </PaneHeader>

    {#if detail && circleWritable.current}
      {#key postId}
        <PaneComposer
          bind:this={composer}
          {teamId}
          {circleName}
          {circleEmoji}
          {postId}
          ready={settled.current}
          sliding={settled.sliding}
          autofocus={composerAutofocus}
        />
      {/key}
    {/if}
  {/if}
</section>

<style>
  [data-pane-sliding] :global(.shimmer-block)::after {
    content: none;
  }
</style>
