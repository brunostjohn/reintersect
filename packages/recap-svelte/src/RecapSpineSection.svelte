<script lang="ts">
  import type { CallSummary, CallSummarySpineSection } from "@reintersect/calls";
  import type { RecapAnnotationSlot, RecapCall, RecapExtraRowsSlot, RecapPerson } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import RecapItemRow from "./RecapItemRow.svelte";
  import RecapNextSteps from "./RecapNextSteps.svelte";
  import RecapOffer from "./RecapOffer.svelte";
  import RecapSection from "./RecapSection.svelte";
  import { RECAP_SECTION_GLYPHS } from "./recapGlyphs";
  import { recapSectionTitle } from "./recapSections";

  interface Props {
    section: CallSummarySpineSection;
    call: RecapCall;
    counterpart: CallSummary["counterpart"];
    ourSide: string;
    extra: boolean;
    people: ReadonlyMap<string, RecapPerson>;
    probableRefs: ReadonlySet<string>;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    annotation?: RecapAnnotationSlot;
    extraRows?: RecapExtraRowsSlot;
  }

  const {
    section,
    call,
    counterpart,
    ourSide,
    extra,
    people,
    probableRefs,
    times,
    onCite,
    annotation,
    extraRows,
  }: Props = $props();

  const title = $derived(recapSectionTitle(section.kind, counterpart));
</script>

<RecapSection
  {title}
  icon={RECAP_SECTION_GLYPHS[section.kind]}
  count={section.entries.length + Number(extra)}
>
  {#if section.kind === "nextSteps"}
    <RecapNextSteps
      entries={section.entries}
      {call}
      {counterpart}
      {ourSide}
      {people}
      {times}
      {onCite}
      {annotation}
      extraRows={extra ? extraRows : undefined}
    />
  {:else if section.kind === "offer"}
    <RecapOffer entries={section.entries} {times} {onCite} {annotation} {extraRows} />
  {:else}
    <ul class="flex flex-col gap-3">
      {#each section.entries as entry (callDebriefRef(entry.target))}
        <RecapItemRow
          item={entry.item}
          target={entry.target}
          {people}
          {probableRefs}
          {times}
          {onCite}
          tagged={section.kind === "lessons"}
          {annotation}
        />
      {/each}
      {@render extraRows?.(section.kind)}
    </ul>
  {/if}
</RecapSection>
