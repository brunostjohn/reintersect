<script lang="ts">
  import type { RecapStoryListState } from "$lib/components/calls/recap/recapStoryZero.svelte";
  import { recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { COMPLETE, type StoryZeroView, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    CALL_FIXTURE_NOW,
    CALL_SUMMARY_FIXTURE,
    callFixture,
    callParticipantFixture,
  } from "$lib/components/calls/block/callFixtures";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
  } from "$lib/components/calls/recap/recapStoryZero.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import DmRecap from "./DmRecap.svelte";

  type Phase = "loading" | "summarizing" | "ready" | "deleted" | "missing";

  interface Props {
    phase?: Phase;
    transcriptState?: RecapStoryListState;
    probable?: boolean;
  }

  const { phase = "ready", transcriptState = "ready", probable = false }: Props = $props();

  const MINUTE = 60_000;

  const VIEWER_ID = "member-story";

  const PARTNER_ID = "member-kai";

  const ADA = callParticipantFixture({ firstName: "Ada", id: "ada", memberId: VIEWER_ID });

  const KAI = callParticipantFixture({ firstName: "Kai", id: "kai", memberId: PARTNER_ID });

  const GUESSED_NOOR = callParticipantFixture({
    firstName: "Noor",
    id: "kai-voice-1",
    kind: "voice",
    identity: "voice:kai:0",
    deviceParticipantId: "kai",
    voiceIndex: 0,
    voiceResolution: "auto",
    personId: "person-noor",
  });

  const GUESSED_SUMMARY = {
    ...CALL_SUMMARY_FIXTURE,
    handles: { m1: [GUESSED_NOOR.id], m2: [ADA.id], m3: [KAI.id] },
  };

  const summary = $derived(probable ? GUESSED_SUMMARY : CALL_SUMMARY_FIXTURE);
  const record = $derived({
    ...callFixture({
      id: RECAP_STORY_CALL_ID,
      teamId: null,
      postId: null,
      dmMemberAId: PARTNER_ID,
      dmMemberBId: VIEWER_ID,
      ringOutcome: "answered",
      createdById: VIEWER_ID,
      status: "ended",
      presentCount: 0,
      presentMemberCount: 0,
      startedAt: CALL_FIXTURE_NOW - 30 * MINUTE,
      endedAt: CALL_FIXTURE_NOW - 6 * MINUTE,
      durationSeconds: 24 * 60,
      processingStatus: phase === "summarizing" ? "summarizing" : "ready",
      summary: phase === "ready" ? summary : null,
      summaryAt: phase === "ready" ? CALL_FIXTURE_NOW - 4 * MINUTE : null,
      recapDeletedAt: phase === "deleted" ? CALL_FIXTURE_NOW : null,
      recapDeletedById: phase === "deleted" ? PARTNER_ID : null,
      participants: probable ? [ADA, KAI, GUESSED_NOOR] : [ADA, KAI],
    }),
    offRecordPeriods: [],
  });

  const PERSON = {
    id: PARTNER_ID,
    user: {
      id: "user-kai",
      firstName: "Kai",
      lastName: "Brennan",
      name: "Kai Brennan",
      image: null,
      imageTransformedAt: null,
    },
  };

  const callView = (): StoryZeroView => {
    if (phase === "loading") return { current: undefined, details: UNKNOWN };
    if (phase === "missing") return { current: undefined, details: COMPLETE };

    return { current: record, details: COMPLETE };
  };

  setAppShellContext();
  setIsPhoneContext();
  provideRecapStoryZero(() => ({
    transcript: phase === "ready" ? recapTranscriptFixture : undefined,
    state: transcriptState,
    views: {
      "calls.byId": callView,
      "people.person": () => ({ current: PERSON, details: COMPLETE }),
    },
  }));
</script>

<div class="fixed inset-0 overflow-y-auto overflow-x-hidden bg-background text-foreground">
  <div class="mx-auto max-w-screen-xl p-4 sm:p-6 lg:p-8">
    <DmRecap
      partnerMemberId={PARTNER_ID}
      callId={RECAP_STORY_CALL_ID}
      initialPane="summary"
      focusSeq={undefined}
      focusMessageId={undefined}
      focusItem={undefined}
      summaryView="all"
    />
  </div>
</div>
