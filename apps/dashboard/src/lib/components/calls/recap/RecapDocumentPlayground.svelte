<script lang="ts">
  import type {
    RecapCall,
    RecapOffRecordGap,
    RecapPane,
    RecapPanelControls,
    RecapPanelOpen,
    RecapPaneProps,
    RecapPerson,
    RecapSummaryView,
  } from "@reintersect/recap-svelte";
  import type { RecapStoryListState, RecapStoryQueryListener } from "./recapStoryZero.svelte";
  import { RecapDocument, segmentTimes } from "@reintersect/recap-svelte";
  import {
    RECAP_LONG_CALL,
    RECAP_LONG_SUMMARY,
    RECAP_PEOPLE,
    RECAP_SUMMARY_FIXTURES,
    type RecapSummaryFixture,
    recapCallFixture,
    recapLongTranscriptFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import {
    STORY_AVATAR_IMAGE,
    STORY_AVATAR_TRANSFORMED_AT,
  } from "$lib/components/calls/stories/fixtures";
  import MemberRecapChat from "./MemberRecapChat.svelte";
  import MemberRecapTranscript from "./MemberRecapTranscript.svelte";
  import RecapBreadcrumbs from "./RecapBreadcrumbs.svelte";
  import RecapDeleteDialog from "./RecapDeleteDialog.svelte";
  import RecapMenu from "./RecapMenu.svelte";
  import RecapShare from "./RecapShare.svelte";
  import { recapCrumb } from "./recapCrumb";
  import {
    provideRecapStoryZero,
    RECAP_STORY_CALL_ID,
    RECAP_STORY_TEAM_ID,
  } from "./recapStoryZero.svelte";

  type Phase =
    | "ready"
    | "degraded"
    | "transcribing"
    | "summarizing"
    | "failed"
    | "skipped"
    | "deleted"
    | "offRecord";

  interface Props {
    phase?: Phase;
    transcriptState?: RecapStoryListState;
    long?: boolean;
    fixture?: RecapSummaryFixture;
    initialPane?: RecapPane;
    focusSeq?: number;
    focusMessageId?: string;
    view?: RecapSummaryView;
    followUp?: boolean;
    deletable?: boolean;
    onCite?: (seq: number) => void;
    onPaneChange?: (pane: RecapPane) => void;
    onPanelOpen?: (open: RecapPanelOpen) => void;
    onViewChange?: (view: RecapSummaryView) => void;
    onQuery?: RecapStoryQueryListener;
    onCopyMarkdown?: () => void;
    onCopyLink?: () => void;
  }

  const {
    phase = "ready",
    transcriptState = "ready",
    long = false,
    fixture = "decide",
    initialPane,
    focusSeq,
    focusMessageId,
    view,
    followUp = false,
    deletable = false,
    onCite,
    onPaneChange,
    onPanelOpen,
    onViewChange,
    onQuery,
    onCopyMarkdown = () => undefined,
    onCopyLink = () => undefined,
  }: Props = $props();

  setIsPhoneContext();

  let page = $state<HTMLElement | null>(null);
  let deleteOpen = $state(false);
  let deletedHere = $state(false);

  const PHASES: Record<Phase, Partial<RecapCall>> = {
    ready: {},
    degraded: { degraded: true, degradedGapMinutes: 4 },
    transcribing: { status: "transcribing", summary: null },
    summarizing: { status: "summarizing", summary: null },
    failed: { status: "failed", summary: null },
    skipped: { status: "skipped", summary: null },
    deleted: { status: "deleted", summary: null, deletedBy: "Ada Lovelace" },
    offRecord: {},
  };

  const OFF_RECORD_GAPS: readonly RecapOffRecordGap[] = [
    { startMs: 58_000, endMs: 70_000 },
    { startMs: 102_000, endMs: null },
  ];

  const STORY_IMAGES: Record<string, Pick<RecapPerson, "image" | "imageSrcset">> = {
    ada: {
      image: STORY_AVATAR_IMAGE,
      imageSrcset: buildAvatarSrcset({
        image: STORY_AVATAR_IMAGE,
        imageTransformedAt: STORY_AVATAR_TRANSFORMED_AT,
      }),
    },
    sam: { image: STORY_AVATAR_IMAGE, imageSrcset: undefined },
  };

  const PEOPLE = RECAP_PEOPLE.map((person) => ({ ...person, ...STORY_IMAGES[person.id] }));

  const call = $derived(
    recapCallFixture({
      people: PEOPLE,
      summary: long ? RECAP_LONG_SUMMARY : RECAP_SUMMARY_FIXTURES[fixture],
      ...(long ? { durationSeconds: RECAP_LONG_CALL.segments * 6 } : {}),
      ...PHASES[deletedHere ? "deleted" : phase],
    }),
  );
  const deleted = $derived(call.status === "deleted");
  const transcript = $derived.by(() => {
    if (phase === "transcribing") return undefined;

    return long ? recapLongTranscriptFixture(RECAP_LONG_CALL) : recapTranscriptFixture;
  });
  const people = $derived(new Map(call.people.map((person) => [person.id, person] as const)));
  const citeTimes = $derived(segmentTimes(transcript));

  provideRecapStoryZero(() => ({ transcript, state: transcriptState, onQuery }));
</script>

<div
  bind:this={page}
  class="fixed inset-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground"
>
  {#snippet transcriptPane(pane: RecapPaneProps)}
    <MemberRecapTranscript
      callId={RECAP_STORY_CALL_ID}
      teamId={RECAP_STORY_TEAM_ID}
      transcriptVersion={0}
      {people}
      gaps={phase === "offRecord" ? OFF_RECORD_GAPS : []}
      {pane}
    />
  {/snippet}

  {#snippet chatPane(pane: RecapPaneProps)}
    <MemberRecapChat callId={RECAP_STORY_CALL_ID} teamId={RECAP_STORY_TEAM_ID} {people} {pane} />
  {/snippet}

  <RecapDocument
    {call}
    {initialPane}
    {focusSeq}
    {focusMessageId}
    {view}
    {citeTimes}
    pageScroller={page}
    {onCite}
    {onPaneChange}
    {onPanelOpen}
    {onViewChange}
    onRetrySummary={() => undefined}
    transcriptPane={deleted ? undefined : transcriptPane}
    chatPane={deleted ? undefined : chatPane}
  >
    {#snippet breadcrumbs()}
      <RecapBreadcrumbs
        circle={{ label: `${call.circle.emoji} ${call.circle.name}`, href: "#circle" }}
        conversation={{ label: call.subtitle ?? call.title, href: "#conversation" }}
        call={recapCrumb(call.startedAt)}
      />
    {/snippet}

    {#snippet actions(panel: RecapPanelControls)}
      {#if call.summary !== null}
        <RecapShare callId={RECAP_STORY_CALL_ID} shareToken={null} onCopy={() => undefined} />
      {/if}
      <RecapMenu
        canCopyMarkdown={call.summary !== null}
        {onCopyMarkdown}
        {onCopyLink}
        onPanel={deleted ? undefined : panel.open}
        followUp={followUp ? { pending: false, onSelect: () => undefined } : undefined}
        onDelete={deletable && !deleted ? () => (deleteOpen = true) : undefined}
      />
    {/snippet}
  </RecapDocument>

  <RecapDeleteDialog
    bind:open={deleteOpen}
    onConfirm={() => {
      deleteOpen = false;
      deletedHere = true;
    }}
  />
</div>
