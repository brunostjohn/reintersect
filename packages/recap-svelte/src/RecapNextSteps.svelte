<script lang="ts">
  import type { CallSummary, CallSummaryNextStepRef } from "@reintersect/calls";
  import type {
    RecapActionItem,
    RecapAnnotationSlot,
    RecapCall,
    RecapExtraRowsSlot,
    RecapPerson,
    RecapStepSide,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import RecapNextStepRow from "./RecapNextStepRow.svelte";
  import { recapNextStep, recapStepGroups } from "./recapModel";
  import { RecapMounted } from "./recapMounted.svelte";
  import { RECAP_GROUP_HEADING } from "./recapRow";

  interface Props {
    entries: readonly CallSummaryNextStepRef[];
    call: RecapCall;
    counterpart: CallSummary["counterpart"];
    ourSide: string;
    people: ReadonlyMap<string, RecapPerson>;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    annotation?: RecapAnnotationSlot;
    extraRows?: RecapExtraRowsSlot;
  }

  const {
    entries,
    call,
    counterpart,
    ourSide,
    people,
    times,
    onCite,
    annotation,
    extraRows,
  }: Props = $props();

  const headingId = $props.id();
  const mounted = new RecapMounted();

  const steps = $derived(Array.map(entries, (ref) => recapNextStep({ call, people, ref })));
  const groups = $derived(recapStepGroups(steps));

  const sideLabel = (side: RecapStepSide, theirs: string) => {
    if (side === "them") return theirs;
    if (side === "us") return ourSide;

    return m.calls_recap_unassigned();
  };
</script>

{#snippet rows(list: readonly RecapActionItem[], grouped: boolean)}
  {#each list as step (step.key)}
    <RecapNextStepRow {step} {grouped} local={mounted.current} {times} {onCite} {annotation} />
  {/each}
{/snippet}

{#if counterpart}
  <div class="flex flex-col gap-7 pt-1">
    {#each groups as group, index (group.side ?? "none")}
      <section class="flex flex-col gap-2" aria-labelledby="{headingId}-{index}">
        <h4 id="{headingId}-{index}" class={RECAP_GROUP_HEADING}>
          {sideLabel(group.side, counterpart.name)}
        </h4>
        <ul class="flex flex-col gap-3">
          {@render rows(group.steps, true)}
        </ul>
      </section>
    {/each}
    {#if extraRows}
      <ul class="flex flex-col gap-3">
        {@render extraRows("nextSteps")}
      </ul>
    {/if}
  </div>
{:else}
  <ul class="flex flex-col gap-3">
    {@render rows(steps, false)}
    {@render extraRows?.("nextSteps")}
  </ul>
{/if}
