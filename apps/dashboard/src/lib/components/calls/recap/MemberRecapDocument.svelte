<script lang="ts">
  import type { CallDebriefTarget, CallSummarySpineSectionKind } from "@reintersect/calls";
  import type { RecapCiteContext, RecapSummarySlots } from "@reintersect/recap-svelte";
  import type { ComponentProps } from "svelte";
  import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
  import type { DebriefOpenKind } from "./debrief";
  import type {
    RecapDecisionMode,
    RecapDecisionRowModel,
    RecapDoItStep,
    RecapVoicesSection,
  } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import { RecapDocument, recapCites } from "@reintersect/recap-svelte";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { recapDoItWindow } from "$lib/components/calls/echo/doIt";
  import InlineDoItButton from "$lib/components/calls/echo/InlineDoItButton.svelte";
  import { useOneTapDoIt } from "$lib/components/calls/echo/useOneTapDoIt.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { DebriefAnnotation, DebriefCarried, DebriefLede, RecapDebrief } from "./debrief";
  import RecapDecisionRow from "./RecapDecisionRow.svelte";
  import RecapSendToGuestsDialog from "./RecapSendToGuestsDialog.svelte";
  import RecapSendToGuestsRow from "./RecapSendToGuestsRow.svelte";
  import RecapVoices from "./RecapVoices.svelte";
  import { useRecapGuestSend } from "./useRecapGuestSend.svelte";

  const CARRIED_KINDS: readonly CallSummarySpineSectionKind[] = ["nextSteps"];

  interface Props extends Omit<ComponentProps<typeof RecapDocument>, keyof RecapSummarySlots> {
    callId: string;
    postId: string | null;
    teamId: string | null;
    summaryAt: number | null;
    transcriptVersion: number;
    circle: string;
    markKept?: (memoryId: string) => Promise<CallPromiseKeepOutcome>;
    decision?: RecapDecisionRowModel | null;
    ondecide?: (mode: RecapDecisionMode) => void;
    voices?: RecapVoicesSection | null;
  }

  const {
    callId,
    postId,
    teamId,
    summaryAt,
    transcriptVersion,
    circle,
    markKept,
    decision = null,
    ondecide,
    voices = null,
    citeTimes,
    footer,
    ...documentProps
  }: Props = $props();

  const callNoun = useCallNoun();
  const circleWritable = useCircleWritable();
  const guestSend = useRecapGuestSend(() => callId);
  const doIt = useOneTapDoIt({
    postId: () => postId,
    teamId: () => teamId,
    context: ({ index, text, atMs }: RecapDoItStep) => ({
      task: text,
      call: { callId, source: "recap", nextStepIndex: index, ...recapDoItWindow(atMs) },
    }),
    analytics: () => ({ source: "recap_item", call_id: callId }),
  });

  const debrief = new RecapDebrief(() => ({
    callId,
    teamId,
    summaryAt,
    transcriptVersion,
    markKept,
  }));

  let namingVoice = $state(false);
  let lastVoices = $state.raw<RecapVoicesSection | null>(null);

  const shownVoices = $derived(voices ?? (namingVoice ? lastVoices : null));
  const view = $derived(documentProps.call.status === "ready" ? debrief.view : null);
  const times = $derived(new Map([...citeTimes, ...debrief.times]));
  const counterpart = $derived(documentProps.call.summary?.counterpart?.name ?? null);
  const carried = $derived(view !== null && view.carried.length > 0);
  const continuesList = $derived(
    counterpart === null && (documentProps.call.summary?.nextSteps.length ?? 0) > 0,
  );
  const decisionRow = $derived(
    decision !== null && (ondecide !== undefined || decision.state !== "make") ? decision : null,
  );
  const canDoIt = $derived(
    documentProps.call.status === "ready" && teamId !== null && circleWritable.current,
  );
  const annotated = $derived((view !== null && view.annotations.size > 0) || canDoIt);
  const guestRow = $derived(guestSend.shown && circleWritable.current);

  const doItStep = (index: number, known: ReadonlyMap<number, number>) =>
    Option.getOrNull(
      Option.flatMap(
        Array.get(documentProps.call.summary?.nextSteps ?? [], index),
        ({ text, cites }) =>
          Option.map(
            Array.findFirst(recapCites(cites), (seq) => known.has(seq)),
            (seq): RecapDoItStep => ({ index, text, atMs: known.get(seq) ?? 0 }),
          ),
      ),
    );

  const open = (kind: DebriefOpenKind) =>
    analytics.capture("call_debrief_source_opened", { call_id: callId, kind });

  watch(
    () => voices,
    (next) => {
      if (next !== null) lastVoices = next;
    },
  );

  watch(
    () => view !== null,
    (shown, before) => {
      if (!shown || before) return;

      analytics.capture("call_debrief_viewed", { call_id: callId });
    },
  );
</script>

{#snippet lede(cite: RecapCiteContext)}
  {#if view?.lede}
    <DebriefLede line={view.lede} {circle} {cite} onopen={open} />
  {/if}
{/snippet}

{#snippet annotation(target: CallDebriefTarget, cite: RecapCiteContext)}
  {#if canDoIt && target._tag === "nextStep"}
    {@const step = doItStep(target.index, cite.times)}
    {#if step !== null}
      <div class="mt-1 flex min-h-6 items-center">
        <InlineDoItButton blocked={doIt.blocked} onstart={() => doIt.start(step)} />
      </div>
    {/if}
  {/if}
  {#each view?.annotations.get(callDebriefRef(target)) ?? [] as line (line.key)}
    <DebriefAnnotation {line} {cite} onopen={open} />
  {/each}
{/snippet}

{#snippet extraRows(kind: CallSummarySpineSectionKind)}
  {#if kind === "nextSteps" && carried}
    <DebriefCarried
      rows={view?.carried ?? []}
      {counterpart}
      people={documentProps.call.people}
      continues={continuesList}
      onkeep={markKept ? (memoryId) => void debrief.keep(memoryId) : undefined}
      onopen={open}
    />
  {:else if kind === "agreed" && decisionRow !== null}
    <RecapDecisionRow row={decisionRow} {ondecide} />
  {/if}
{/snippet}

{#snippet footerRows()}
  <div class="flex flex-col gap-10">
    {#if guestRow}
      <RecapSendToGuestsRow sends={guestSend.sends} onOpen={() => (guestSend.open = true)} />
    {:else}
      {@render footer?.()}
    {/if}
    {#if shownVoices !== null}
      <RecapVoices bind:picking={namingVoice} {callId} {transcriptVersion} section={shownVoices} />
    {/if}
  </div>
{/snippet}

<RecapDocument
  {...documentProps}
  noun={callNoun()}
  footer={guestRow || footer !== undefined || shownVoices !== null ? footerRows : undefined}
  citeTimes={times}
  lede={view?.lede ? lede : undefined}
  annotation={annotated ? annotation : undefined}
  extraRows={carried || decisionRow !== null ? extraRows : undefined}
  extraRowKinds={carried ? CARRIED_KINDS : undefined}
/>

<RecapSendToGuestsDialog
  bind:open={guestSend.open}
  guests={guestSend.guests}
  pending={guestSend.pending}
  onSend={(inviteIds) => void guestSend.send(inviteIds)}
/>
