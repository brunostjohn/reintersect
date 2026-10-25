<script lang="ts">
  import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
  import type { RecapDecisionMode, RecapDecisionRowModel } from "./types";
  import { GuestRecapView, segmentTimes } from "@reintersect/recap-svelte";
  import {
    guestRecapFixture,
    RECAP_PEOPLE,
    RECAP_SUMMARY_FIXTURES,
    recapCallFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import MemberRecapChat from "./MemberRecapChat.svelte";
  import MemberRecapDocument from "./MemberRecapDocument.svelte";
  import MemberRecapTranscript from "./MemberRecapTranscript.svelte";
  import RecapBreadcrumbs from "./RecapBreadcrumbs.svelte";
  import RecapMenu from "./RecapMenu.svelte";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
    RECAP_STORY_POST_ID,
    RECAP_STORY_TEAM_ID,
  } from "./recapStoryZero.svelte";

  interface Props {
    decision?: RecapDecisionRowModel | null;
    guest?: boolean;
    readOnly?: boolean;
    ondecide?: (mode: RecapDecisionMode) => void;
  }

  const {
    decision = null,
    guest = false,
    readOnly = false,
    ondecide = () => undefined,
  }: Props = $props();

  const SUMMARY = RECAP_SUMMARY_FIXTURES.decide;

  setIsPhoneContext();

  let page = $state<HTMLElement | null>(null);
  let requested = $state(false);

  const call = recapCallFixture({ people: RECAP_PEOPLE, summary: SUMMARY });
  const people = new Map(call.people.map((person) => [person.id, person] as const));
  const citeTimes = segmentTimes(recapTranscriptFixture);
  const recap = guestRecapFixture({ summary: SUMMARY });
  const shown = $derived<RecapDecisionRowModel | null>(
    requested && decision !== null && decision.state !== "open"
      ? { ...decision, pending: true }
      : decision,
  );

  provideRecapStoryZero(() => ({
    transcript: recapTranscriptFixture,
    state: "ready",
    views: {
      "calls.debrief": () => ({ current: undefined, details: COMPLETE }),
    },
  }));

  const markKept = (): Promise<CallPromiseKeepOutcome> => Promise.resolve("kept");

  const decide = (mode: RecapDecisionMode) => {
    requested = true;
    ondecide(mode);
  };
</script>

{#if guest}
  <div class="fixed inset-0">
    <GuestRecapView {recap} />
  </div>
{:else}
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
      markKept={readOnly ? undefined : markKept}
      decision={shown}
      ondecide={readOnly ? undefined : decide}
      {citeTimes}
      pageScroller={page}
      onRetrySummary={readOnly ? undefined : () => undefined}
    >
      {#snippet breadcrumbs()}
        <RecapBreadcrumbs
          circle={{ label: `${call.circle.emoji} ${call.circle.name}`, href: "#circle" }}
          conversation={{ label: call.subtitle ?? call.title, href: "#conversation" }}
          call={call.title}
        />
      {/snippet}

      {#snippet actions()}
        <RecapMenu canCopyMarkdown onCopyMarkdown={() => undefined} onCopyLink={() => undefined} />
      {/snippet}

      {#snippet transcriptPane(pane)}
        <MemberRecapTranscript
          callId={RECAP_STORY_CALL_ID}
          teamId={RECAP_STORY_TEAM_ID}
          transcriptVersion={0}
          {people}
          gaps={[]}
          {pane}
        />
      {/snippet}

      {#snippet chatPane(pane)}
        <MemberRecapChat
          callId={RECAP_STORY_CALL_ID}
          teamId={RECAP_STORY_TEAM_ID}
          {people}
          {pane}
        />
      {/snippet}
    </MemberRecapDocument>
  </div>
{/if}
