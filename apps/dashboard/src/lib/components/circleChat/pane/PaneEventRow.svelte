<script lang="ts">
  import type { CircleChatPaneEventRow } from "@reintersect/zero";
  import type { ChatMessageRow, StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PaneAgreement, PaneDecisionBody, PaneOpening as PaneOpeningRow } from "./paneRows";
  import { Skeleton } from "@reintersect/ui";
  import ChatDaySeparator from "$lib/components/circleChat/chat/ChatDaySeparator.svelte";
  import { continuesChatGroup } from "$lib/components/circleChat/chat/chatGrouping";
  import ConversationEventRow from "$lib/components/teams/postView/ConversationEventRow.svelte";
  import PaneCallTopicRow from "./PaneCallTopicRow.svelte";
  import PaneDecisionCard from "./PaneDecisionCard.svelte";
  import PaneMemoTopicRow from "./PaneMemoTopicRow.svelte";
  import PaneMessageRow from "./PaneMessageRow.svelte";
  import PaneOpening from "./PaneOpening.svelte";
  import PaneStatusChange from "./PaneStatusChange.svelte";
  import { paneMemoTopic } from "./paneMemoTopic";
  import {
    decisionTimesAround,
    paneEventShownTime,
    paneEventTime,
    paneEventView,
    paneNeighbourShownTime,
    paneNeighbourTime,
    paneTimeLabel,
    startsPaneDay,
    statusChangesAround,
    withoutDecisionEchoes,
  } from "./paneTimeline";

  type PaneEvent = CircleChatPaneEventRow;

  interface Props {
    event: PaneEvent;
    previous: PaneEvent | null | undefined;
    next: PaneEvent | null | undefined;
    history: ReadonlyArray<StatusHistoryItem>;
    opening: PaneOpeningRow | null;
    decision: PaneDecisionBody | null;
    agreement: PaneAgreement | null;
    teamId: string;
    teamSlug: string;
    viewerId: string;
    now?: number;
    onjump: (messageId: string) => void;
    messageOf: (event: PaneEvent) => ChatMessageRow | null;
  }

  const {
    event,
    previous,
    next,
    history,
    opening,
    decision,
    agreement,
    teamId,
    teamSlug,
    viewerId,
    now,
    onjump,
    messageOf,
  }: Props = $props();

  const view = $derived(paneEventView(event));
  const activityEvent = $derived({ ...event, reply: undefined });
  const time = $derived(paneEventTime(event));
  const shownTime = $derived(paneEventShownTime(event));
  const head = $derived(previous === undefined ? opening : null);
  const previousTime = $derived(head === null ? paneNeighbourTime(previous) : head.createdAt);
  const previousShownTime = $derived(
    head === null ? paneNeighbourShownTime(previous) : head.createdAt,
  );
  const decisionTimes = $derived(decisionTimesAround({ event, previous, next }));
  const around = $derived.by(() => {
    const { before, after } = statusChangesAround(history, {
      time,
      previous: previousTime,
      next: paneNeighbourTime(next),
    });

    return {
      before: withoutDecisionEchoes(before, decisionTimes),
      after: withoutDecisionEchoes(after, decisionTimes),
    };
  });
  const startsDay = $derived(startsPaneDay({ time: shownTime, previous: previousShownTime }));
  const message = $derived(view === "message" ? messageOf(event) : null);
  const previousMessage = $derived.by(() => {
    if (head !== null || previous === undefined) return undefined;
    if (previous === null) return null;
    if (paneEventView(previous) !== "message") return undefined;

    return messageOf(previous) ?? undefined;
  });
  const grouped = $derived(
    message !== null &&
      around.before.length === 0 &&
      !startsDay &&
      continuesChatGroup({
        row: message,
        previous: previousMessage,
        mark: "none",
        firstUnread: false,
      }),
  );
</script>

{#if head}
  <ChatDaySeparator at={head.createdAt} {now} />
  <PaneOpening opening={head} />
{/if}

{#if startsDay}
  <ChatDaySeparator at={shownTime} {now} />
{/if}

{#each around.before as item (item.id)}
  <PaneStatusChange {item} {agreement} {onjump} />
{/each}

{#if message && event.reply}
  <PaneMessageRow row={message} {grouped} />
{:else if view === "callTopic"}
  <PaneCallTopicRow call={event.call} at={time} {teamSlug} />
{:else if view === "memoTopic"}
  <PaneMemoTopicRow memo={paneMemoTopic(event, viewerId)} at={time} />
{:else if view === "decision" && event.decisionId}
  <PaneDecisionCard
    decisionId={event.decisionId}
    postId={event.rootPostId}
    updated={event.kind === "postDecisionUpdated"}
    at={time}
    current={decision}
  />
{:else if view === "activity"}
  <ConversationEventRow
    event={activityEvent}
    previousEvent={previous}
    nextEvent={next}
    {teamId}
    {teamSlug}
    formatTime={paneTimeLabel}
    inset="pane"
  />
{:else}
  <div class="flex gap-3 px-4 pb-0.5 pt-2" aria-hidden="true">
    <Skeleton class="size-8 shrink-0 rounded-full" />
    <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
      <Skeleton class="h-3 w-32" />
      <Skeleton class="h-3 w-3/4" />
    </div>
  </div>
{/if}

{#each around.after as item (item.id)}
  <PaneStatusChange {item} {agreement} {onjump} />
{/each}
