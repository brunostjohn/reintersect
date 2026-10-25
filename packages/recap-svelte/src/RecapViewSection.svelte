<script lang="ts">
  import type { CallSummary, CallSummarySpineSectionKind } from "@reintersect/calls";
  import type {
    RecapAnnotationSlot,
    RecapCall,
    RecapExtraRowsSlot,
    RecapPerson,
    RecapSummaryKind,
  } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import { Array, Option } from "effect";
  import RecapItemRow from "./RecapItemRow.svelte";
  import RecapNextSteps from "./RecapNextSteps.svelte";
  import RecapOffer from "./RecapOffer.svelte";
  import RecapSection from "./RecapSection.svelte";
  import {
    RECAP_TAGGED_VIEWS,
    RECAP_VIEW_SECTIONS,
    recapViewGlyph,
    recapViewItems,
    recapViewSteps,
    recapViewTitle,
  } from "./recapViews";

  interface Props {
    view: RecapSummaryKind;
    summary: CallSummary;
    call: RecapCall;
    ourSide: string;
    people: ReadonlyMap<string, RecapPerson>;
    probableRefs: ReadonlySet<string>;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    extraRowKinds: readonly CallSummarySpineSectionKind[];
    annotation?: RecapAnnotationSlot;
    extraRows?: RecapExtraRowsSlot;
  }

  const {
    view,
    summary,
    call,
    ourSide,
    people,
    probableRefs,
    times,
    onCite,
    extraRowKinds,
    annotation,
    extraRows,
  }: Props = $props();

  const section = $derived(RECAP_VIEW_SECTIONS[view]);
  const extra = $derived(
    section !== undefined && (section !== "nextSteps" || extraRowKinds.includes("nextSteps")),
  );
  const items = $derived(view === "next-steps" ? [] : recapViewItems(summary, view));
  const steps = $derived(view === "next-steps" ? recapViewSteps(summary) : []);
  const figures = $derived(
    Array.filterMap(items, ({ topic, item, target }) =>
      item._tag === "figure" ? Option.some({ topic, item, target }) : Option.none(),
    ),
  );
</script>

<RecapSection
  title={recapViewTitle(summary, view)}
  icon={recapViewGlyph(summary, view)}
  count={items.length + steps.length}
>
  {#if view === "next-steps"}
    <RecapNextSteps
      entries={steps}
      {call}
      counterpart={summary.counterpart}
      {ourSide}
      {people}
      {times}
      {onCite}
      {annotation}
      extraRows={extra ? extraRows : undefined}
    />
  {:else if view === "figures"}
    <RecapOffer entries={figures} topics {times} {onCite} {annotation} />
  {:else}
    <ul class="flex flex-col gap-3">
      {#each items as { item, target, topic } (callDebriefRef(target))}
        <RecapItemRow
          {item}
          {target}
          {people}
          {probableRefs}
          {times}
          {onCite}
          topic={topic.title}
          tagged={RECAP_TAGGED_VIEWS.has(view)}
          {annotation}
        />
      {/each}
      {#if section !== undefined && extra}
        {@render extraRows?.(section)}
      {/if}
    </ul>
  {/if}
</RecapSection>
