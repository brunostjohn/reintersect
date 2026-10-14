<script lang="ts">
  import type { CallDebriefTarget, CallSummarySpineSectionKind } from "@reintersect/calls";
  import type { RecapCiteContext, RecapSummarySlots } from "@reintersect/recap-svelte";
  import type { ComponentProps } from "svelte";
  import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
  import type { DebriefOpenKind } from "./debrief";
  import type { RecapDecisionMode, RecapDecisionRowModel } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import { RecapDocument } from "@reintersect/recap-svelte";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { DebriefAnnotation, DebriefCarried, DebriefLede, RecapDebrief } from "./debrief";
  import RecapDecisionRow from "./RecapDecisionRow.svelte";
  import RecapSendToGuestsDialog from "./RecapSendToGuestsDialog.svelte";
  import RecapSendToGuestsRow from "./RecapSendToGuestsRow.svelte";
  import { useRecapGuestSend } from "./useRecapGuestSend.svelte";

  const CARRIED_KINDS: readonly CallSummarySpineSectionKind[] = ["nextSteps"];

  interface Props extends Omit<ComponentProps<typeof RecapDocument>, keyof RecapSummarySlots> {
    callId: string;
    teamId: string | null;
    summaryAt: number | null;
    transcriptVersion: number;
    circle: string;
    markKept?: (memoryId: string) => Promise<CallPromiseKeepOutcome>;
    decision?: RecapDecisionRowModel | null;
    ondecide?: (mode: RecapDecisionMode) => void;
  }

  const {
    callId,
    teamId,
    summaryAt,
    transcriptVersion,
    circle,
    markKept,
    decision = null,
    ondecide,
    citeTimes,
    footer,
    ...documentProps
  }: Props = $props();

  const circleWritable = useCircleWritable();
  const guestSend = useRecapGuestSend(() => callId);

  const debrief = new RecapDebrief(() => ({
    callId,
    teamId,
    summaryAt,
    transcriptVersion,
    markKept,
  }));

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

  const open = (kind: DebriefOpenKind) =>
    analytics.capture("call_debrief_source_opened", { call_id: callId, kind });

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

{#snippet guestSendRow()}
  <RecapSendToGuestsRow sends={guestSend.sends} onOpen={() => (guestSend.open = true)} />
{/snippet}

<RecapDocument
  {...documentProps}
  footer={guestSend.shown && circleWritable.current ? guestSendRow : footer}
  citeTimes={times}
  lede={view?.lede ? lede : undefined}
  annotation={view !== null && view.annotations.size > 0 ? annotation : undefined}
  extraRows={carried || decisionRow !== null ? extraRows : undefined}
  extraRowKinds={carried ? CARRIED_KINDS : undefined}
/>

<RecapSendToGuestsDialog
  bind:open={guestSend.open}
  guests={guestSend.guests}
  pending={guestSend.pending}
  onSend={(inviteIds) => void guestSend.send(inviteIds)}
/>
