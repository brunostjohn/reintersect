<script lang="ts">
  import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
  import { segmentTimes } from "@reintersect/recap-svelte";
  import {
    RECAP_PEOPLE,
    RECAP_SUMMARY_FIXTURES,
    recapCallFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import MemberRecapDocument from "./MemberRecapDocument.svelte";
  import RecapBreadcrumbs from "./RecapBreadcrumbs.svelte";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
    RECAP_STORY_POST_ID,
    RECAP_STORY_TEAM_ID,
  } from "./recapStoryZero.svelte";

  interface Props {
    sent?: boolean;
  }

  const { sent = false }: Props = $props();

  const JOINED_AT = Date.now() - 2 * 60 * 60_000;
  const SENT_AT = Date.now() - 20 * 60_000;
  const SUMMARY = RECAP_SUMMARY_FIXTURES.decide;

  setIsPhoneContext();

  let page = $state<HTMLElement | null>(null);

  const call = recapCallFixture({ people: RECAP_PEOPLE, summary: SUMMARY });
  const citeTimes = segmentTimes(recapTranscriptFixture);

  const guest = (inviteId: string, guestName: string) => ({
    kind: "guest",
    inviteId,
    guestName,
    firstJoinedAt: JOINED_AT,
  });

  const invite = (id: string, email: string) => ({
    id,
    email,
    cancelledAt: null,
    recapSentAt: sent ? SENT_AT : null,
  });

  const record = $derived({
    id: RECAP_STORY_CALL_ID,
    processingStatus: "ready",
    summary: SUMMARY,
    recapDeletedAt: null,
    participants: [guest("invite-alex", "Alex Chen"), guest("invite-sam", "Sam Ortiz")],
    invites: [
      invite("invite-alex", "alex@northwind.com"),
      invite("invite-sam", "sam@northwind.com"),
    ],
  });

  provideRecapStoryZero(() => ({
    transcript: recapTranscriptFixture,
    state: "ready",
    views: {
      "calls.byId": () => ({ current: record, details: COMPLETE }),
      "orgs.current": () => ({ current: { callRecapEmailsToGuests: false }, details: COMPLETE }),
      "calls.debrief": () => ({ current: undefined, details: COMPLETE }),
    },
  }));

  const markKept = (): Promise<CallPromiseKeepOutcome> => Promise.resolve("kept");
</script>

<div
  bind:this={page}
  class="fixed inset-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground"
>
  <MemberRecapDocument
    {call}
    callId={RECAP_STORY_CALL_ID}
    postId={RECAP_STORY_POST_ID}
    teamId={RECAP_STORY_TEAM_ID}
    summaryAt={null}
    transcriptVersion={0}
    circle={`${call.circle.emoji} ${call.circle.name}`}
    {markKept}
    {citeTimes}
    pageScroller={page}
    onRetrySummary={() => undefined}
  >
    {#snippet breadcrumbs()}
      <RecapBreadcrumbs
        circle={{ label: `${call.circle.emoji} ${call.circle.name}`, href: "#circle" }}
        conversation={{ label: call.subtitle ?? call.title, href: "#conversation" }}
        call={call.title}
      />
    {/snippet}
  </MemberRecapDocument>
</div>
