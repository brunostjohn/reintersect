<script lang="ts">
  import type { CallDebriefTarget, CallSummarySpineSectionKind } from "@reintersect/calls";
  import type { Attachment } from "svelte/attachments";
  import type { RecapSummaryFixture } from "./recapSummaryFixtures";
  import type { RecapCiteContext, RecapSummaryView, RecapViewer } from "./types";
  import {
    CALL_SUMMARY_REINTERSECT_OWNER,
    callDebriefRef,
    summaryProbableRefs,
  } from "@reintersect/calls";
  import RecapCites from "./RecapCites.svelte";
  import RecapNotes from "./RecapNotes.svelte";
  import RecapSummary from "./RecapSummary.svelte";
  import { recapCallFixture, recapTranscriptFixture } from "./recapFixtures";
  import { recapPeopleByHandle, segmentTimes } from "./recapModel";
  import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

  interface Props {
    fixture?: RecapSummaryFixture;
    viewer?: RecapViewer;
    slots?: boolean;
    part?: "summary" | "notes";
    view?: RecapSummaryView;
    scrolled?: number;
    timestamps?: boolean;
    probable?: string;
    reintersectStep?: boolean;
    onCite?: (seq: number) => void;
    onViewChange?: (view: RecapSummaryView) => void;
  }

  const {
    fixture = "decide",
    viewer = "member",
    slots = false,
    part = "summary",
    view = "all",
    scrolled = 0,
    timestamps = true,
    probable,
    reintersectStep = false,
    onCite = () => undefined,
    onViewChange,
  }: Props = $props();

  const ANNOTATED = new Set(["n0", "t0.i0", "t1.i0", "t1.i1", "t0.i3", "t2.i2", "t2.i3"]);
  const REINTERSECT_STEP = {
    owner: CALL_SUMMARY_REINTERSECT_OWNER,
    text: "Draft the pricing sheet.",
    due: null,
    cites: ["s5"],
  };

  const guest = $derived(viewer === "guest");
  const fixtureSummary = $derived(RECAP_SUMMARY_FIXTURES[fixture]);
  const summary = $derived(
    reintersectStep
      ? { ...fixtureSummary, nextSteps: [...fixtureSummary.nextSteps, REINTERSECT_STEP] }
      : fixtureSummary,
  );
  const probableRefs = $derived(
    probable === undefined
      ? []
      : summaryProbableRefs({
          summary,
          handles: new Map([["room-voice", probable]]),
          participants: [{ id: "room-voice", kind: "voice", voiceResolution: "auto" }],
          segments: [],
        }),
  );
  const call = $derived(
    recapCallFixture({
      summary,
      viewerParticipantIds: guest ? ["priya"] : ["ada"],
      probableRefs,
    }),
  );
  const times = segmentTimes(recapTranscriptFixture);

  const scrollTo: Attachment<HTMLDivElement> = (node) => {
    node.scrollTop = scrolled;
  };
</script>

{#snippet lede(cite: RecapCiteContext)}
  <p
    class="rounded-md border border-dashed border-border px-3 py-2 text-[13px] text-muted-foreground"
  >
    lede slot: the members-only opening paragraph<RecapCites cites={[0, 4]} {...cite} />
  </p>
{/snippet}

{#snippet annotation(target: CallDebriefTarget, cite: RecapCiteContext)}
  {#if ANNOTATED.has(callDebriefRef(target))}
    <p
      class="mt-1 rounded-md border border-dashed border-border px-2.5 py-1.5 text-[13px] leading-5 text-muted-foreground"
    >
      annotation slot: {callDebriefRef(target)}<RecapCites cites={[6]} {...cite} />
    </p>
  {/if}
{/snippet}

{#snippet extraRows(kind: CallSummarySpineSectionKind)}
  {#if kind === "nextSteps"}
    <li class="rounded border border-dashed border-border px-2 text-[13px] text-muted-foreground">
      extraRows slot: carried from an earlier call
    </li>
  {/if}
{/snippet}

<div class="fixed inset-0 overflow-y-auto bg-background text-foreground" {@attach scrollTo}>
  <div class="mx-auto max-w-[44rem] p-4 sm:p-8">
    {#if call.summary && part === "notes"}
      <RecapNotes
        summary={call.summary}
        inSpine={new Set()}
        people={recapPeopleByHandle(call.people)}
        probableRefs={new Set(probableRefs)}
        {times}
        {onCite}
      />
    {:else if call.summary}
      <RecapSummary
        {call}
        summary={call.summary}
        {times}
        onCite={timestamps ? onCite : undefined}
        {view}
        {onViewChange}
        workspaceName={guest ? "Acme" : undefined}
        lede={slots ? lede : undefined}
        annotation={slots ? annotation : undefined}
        extraRows={slots ? extraRows : undefined}
        extraRowKinds={slots ? ["nextSteps"] : []}
      />
    {/if}
  </div>
</div>
