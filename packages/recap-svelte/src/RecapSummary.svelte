<script lang="ts">
  import type { CallSummary } from "@reintersect/calls";
  import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
  import type { RecapCall, RecapSummarySlots, RecapSummaryView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { encodeCallSummaryTargetParam } from "@reintersect/effect/schema/externalReferences";
  import { Array, Option } from "effect";
  import { watch } from "runed";
  import { tick } from "svelte";
  import "./recapRing.css";
  import RecapCitedText from "./RecapCitedText.svelte";
  import RecapNotes from "./RecapNotes.svelte";
  import RecapSpineSection from "./RecapSpineSection.svelte";
  import RecapViewChips from "./RecapViewChips.svelte";
  import RecapViewSection from "./RecapViewSection.svelte";
  import { landOnRecapTarget, recapTargetIn } from "./recapLanding";
  import {
    recapCiteContext,
    recapCites,
    recapPeopleByHandle,
    recapSpine,
    recapSpineKeys,
  } from "./recapModel";
  import { recapTargetAttributes } from "./recapTarget";
  import { recapViewChips } from "./recapViews";

  const RESULTS_GAP_PX = 24;

  interface Props extends RecapSummarySlots {
    call: RecapCall;
    summary: CallSummary;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    workspaceName?: string;
    view?: RecapSummaryView;
    focus?: CallSummaryTarget;
    onViewChange?: (view: RecapSummaryView) => void;
  }

  const {
    call,
    summary,
    times,
    onCite,
    workspaceName,
    view = "all",
    focus,
    onViewChange,
    lede,
    annotation,
    extraRows,
    extraRowKinds = [],
  }: Props = $props();

  let current = $derived(view);
  let article = $state<HTMLElement>();
  let bar = $state<HTMLDivElement>();
  let results = $state<HTMLDivElement>();
  let barHeight = $state(0);

  const people = $derived(recapPeopleByHandle(call.people));
  const overviewCites = $derived(recapCites(summary.overview.cites));
  const spine = $derived(recapSpine(summary, extraRowKinds));
  const inSpine = $derived(recapSpineKeys(spine));
  const ourSide = $derived(workspaceName ?? m.calls_recap_next_steps_ours());
  const chips = $derived(recapViewChips(summary));
  const focusKey = $derived(focus === undefined ? null : encodeCallSummaryTargetParam(focus));
  const shown = $derived(
    Option.match(
      Array.findFirst(chips, (chip) => chip.view === current),
      {
        onNone: (): RecapSummaryView => "all",
        onSome: (chip) => chip.view,
      },
    ),
  );

  const select = async (next: RecapSummaryView) => {
    current = next;
    onViewChange?.(next);
    await tick();

    if (bar === undefined || results === undefined) return;
    if (results.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom) return;

    results.scrollIntoView({ block: "start" });
  };

  watch([() => article, () => focusKey], ([root, key]) => {
    if (root === undefined || key === null) return;
    if (shown !== "all" && Option.isNone(recapTargetIn(root, key))) current = "all";

    return landOnRecapTarget({ root, key });
  });
</script>

<article
  bind:this={article}
  class="@container/summary flex flex-col gap-10"
  aria-label={m.calls_recap_summary_label()}
>
  <div class="flex flex-col gap-4">
    <h2
      class="text-[1.375rem] font-semibold leading-7 tracking-[-0.02em] [text-wrap:balance] sm:text-2xl sm:leading-8"
    >
      {summary.headline}
    </h2>
    <p
      {...recapTargetAttributes({ _tag: "overview" })}
      data-recap-text=""
      class="relative max-w-[65ch] text-base leading-[1.65] text-foreground [text-wrap:pretty]"
    >
      <RecapCitedText text={summary.overview.text} cites={overviewCites} {times} {onCite} />
    </p>
    {#if lede}
      <div class="mt-2">{@render lede(recapCiteContext(times, onCite))}</div>
    {/if}
  </div>

  {#if chips.length > 0}
    <div
      bind:this={bar}
      bind:offsetHeight={barHeight}
      data-desktop-titlebar-controls
      class="recap-chips sticky z-10 -mx-3 -mb-4 -mt-4 bg-background px-3 py-2"
    >
      <RecapViewChips {chips} view={shown} onSelect={(next) => void select(next)} />
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-x-0 top-full h-6 bg-gradient-to-b from-background to-background/0"
      ></div>
    </div>
  {/if}

  <div
    bind:this={results}
    class="flex flex-col gap-10"
    style:scroll-margin-top="{barHeight + RESULTS_GAP_PX}px"
  >
    {#if shown === "all"}
      {#each spine as section (section.kind)}
        <RecapSpineSection
          {section}
          {call}
          counterpart={summary.counterpart}
          {ourSide}
          extra={extraRowKinds.includes(section.kind)}
          {people}
          {times}
          {onCite}
          {annotation}
          {extraRows}
        />
      {/each}

      <RecapNotes {summary} {inSpine} {people} {times} {onCite} {annotation} />
    {:else}
      <RecapViewSection
        view={shown}
        {summary}
        {call}
        {ourSide}
        {people}
        {times}
        {onCite}
        {extraRowKinds}
        {annotation}
        {extraRows}
      />
    {/if}
  </div>
</article>

<style>
  .recap-chips {
    top: var(--recap-chips-top, var(--mobile-topbar-offset, 0px));
  }

  @media (min-width: 1024px) {
    .recap-chips {
      top: var(--recap-chips-top, 0px);
    }
  }
</style>
