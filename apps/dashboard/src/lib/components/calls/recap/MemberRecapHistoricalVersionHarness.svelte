<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { RecapStoryQueryListener } from "./recapStoryZero.svelte";
  import { m } from "@reintersect/copy/messages";
  import { recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { CALL_SUMMARY_FIXTURE, callFixture } from "$lib/components/calls/block/callFixtures";
  import MemberRecap from "./MemberRecap.svelte";
  import { provideRecapStoryZero } from "./recapStoryZero.svelte";

  interface Props {
    pinnedTranscriptVersion: number;
    onQuery?: RecapStoryQueryListener;
  }

  const { pinnedTranscriptVersion, onQuery }: Props = $props();

  setIsPhoneContext();

  const COMPLETE = { type: "complete" as const };
  const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });
  const call = {
    ...callFixture({
      status: "ended",
      processingStatus: "ready",
      startedAt: 1000,
      endedAt: 300_000,
      durationSeconds: 299,
      timelineOriginMs: 1000,
      transcriptVersion: 5,
      summaryTranscriptVersion: 3,
      summary: CALL_SUMMARY_FIXTURE,
    }),
    offRecordPeriods: [],
  };
  const post = {
    id: "post-1",
    teamId: "team-1",
    team: {
      emoji: "🚀",
      name: m.calls_recap_call_title_fallback({ noun: "meeting" }),
      slug: "launch",
    },
    title: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: m.calls_recap_call_title_fallback({ noun: "meeting" }) }],
        },
      ],
    },
  };

  provideRecapStoryZero(() => ({
    transcript: recapTranscriptFixture,
    state: "ready",
    onQuery,
    views: {
      "calls.byId": () => view(call),
      "posts.thisPost": () => view(post),
      "orgs.current": () => view(undefined),
    },
  }));
</script>

<MemberRecap
  teamSlug="launch"
  postId="post-1"
  callId="call-1"
  source={undefined}
  initialPane="transcript"
  focusSeq={undefined}
  focusMessageId={undefined}
  focusItem={undefined}
  {pinnedTranscriptVersion}
  summaryView="all"
/>
