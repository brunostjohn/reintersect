<script lang="ts">
  import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
  import type { DebriefStoryFixtureName } from "./debriefFixtures";
  import { segmentTimes } from "@reintersect/recap-svelte";
  import {
    RECAP_PEOPLE,
    RECAP_SUMMARY_FIXTURES,
    recapCallFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { Option, Schema } from "effect";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import MemberRecapChat from "$lib/components/calls/recap/MemberRecapChat.svelte";
  import MemberRecapDocument from "$lib/components/calls/recap/MemberRecapDocument.svelte";
  import MemberRecapTranscript from "$lib/components/calls/recap/MemberRecapTranscript.svelte";
  import RecapBreadcrumbs from "$lib/components/calls/recap/RecapBreadcrumbs.svelte";
  import RecapFollowUpButton from "$lib/components/calls/recap/RecapFollowUpButton.svelte";
  import RecapMenu from "$lib/components/calls/recap/RecapMenu.svelte";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
    RECAP_STORY_POST_ID,
    RECAP_STORY_TEAM_ID,
  } from "$lib/components/calls/recap/recapStoryZero.svelte";
  import { DEBRIEF_STORY_FIXTURES } from "./debriefFixtures";

  type StoryKeep = "kept" | "failed" | "slow";

  type StoryFollowUp = "idle" | "pending";

  interface Props {
    fixture?: DebriefStoryFixtureName | null;
    stale?: boolean;
    keep?: StoryKeep;
    followUp?: StoryFollowUp | null;
    onFollowUp?: () => void;
    readOnly?: boolean;
  }

  const {
    fixture = "vendor",
    stale = false,
    keep = "kept",
    followUp = null,
    onFollowUp = () => undefined,
    readOnly = false,
  }: Props = $props();

  const SUMMARY_AT = Date.UTC(2026, 8, 29, 16, 0);
  const KEEP_DELAY_MS = 700;
  const SLOW_KEEP_MS = 600_000;

  const SourcesArgs = Schema.Struct({ memoryIds: Schema.Array(Schema.String) });
  const decodeSourcesArgs = Schema.decodeUnknownOption(SourcesArgs);

  setIsPhoneContext();
  provideCallNoun(() => "meeting");

  let page = $state<HTMLElement | null>(null);

  const story = $derived(fixture === null ? null : DEBRIEF_STORY_FIXTURES[fixture]);
  const call = $derived(
    recapCallFixture({
      people: RECAP_PEOPLE,
      summary: RECAP_SUMMARY_FIXTURES[story?.summary ?? "assess"],
    }),
  );
  const people = $derived(new Map(call.people.map((person) => [person.id, person] as const)));
  const citeTimes = segmentTimes(recapTranscriptFixture);

  provideRecapStoryZero(() => ({
    transcript: recapTranscriptFixture,
    state: "ready",
    views: {
      "calls.debrief": () => ({
        current:
          story === null
            ? undefined
            : {
                id: "debrief-story",
                callId: RECAP_STORY_CALL_ID,
                teamId: RECAP_STORY_TEAM_ID,
                debrief: story.debrief,
                updatedAt: stale ? SUMMARY_AT - 60_000 : SUMMARY_AT + 60_000,
              },
        details: COMPLETE,
      }),
      "calls.debriefSources": (args) => ({
        current: Option.match(decodeSourcesArgs(args), {
          onNone: () => [],
          onSome: ({ memoryIds }) =>
            (story?.memories ?? []).filter((memory) => memoryIds.includes(memory.id)),
        }),
        details: COMPLETE,
      }),
    },
  }));

  const markKept = () =>
    new Promise<CallPromiseKeepOutcome>((resolve) => {
      setTimeout(
        () => resolve(keep === "failed" ? "failed" : "kept"),
        keep === "slow" ? SLOW_KEEP_MS : KEEP_DELAY_MS,
      );
    });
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
    summaryAt={SUMMARY_AT}
    transcriptVersion={0}
    circle={`${call.circle.emoji} ${call.circle.name}`}
    markKept={readOnly ? undefined : markKept}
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
      {#if followUp !== null}
        <RecapFollowUpButton pending={followUp === "pending"} onclick={onFollowUp} />
      {/if}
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
      <MemberRecapChat callId={RECAP_STORY_CALL_ID} teamId={RECAP_STORY_TEAM_ID} {people} {pane} />
    {/snippet}
  </MemberRecapDocument>
</div>
