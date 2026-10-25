<script lang="ts">
  import type {
    CallSummary,
    CallSummaryNextStepRef,
    CallSummarySpineSection,
  } from "@reintersect/calls";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import {
    callDebriefRef,
    callSummaryItemText,
    callSummaryOwnerName,
    callSummarySpine,
  } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { recapSectionTitle } from "@reintersect/recap-svelte/sections";
  import { Array, Option } from "effect";
  import CallSummarySection from "./CallSummarySection.svelte";
  import { summaryCountsLabel } from "./callSummaryCounts";

  interface Props {
    summary: CallSummary;
    handles: ReadonlyMap<string, string>;
    onCite?: (seq: number) => void;
    detailsOpen?: boolean;
  }

  let { summary, handles, onCite, detailsOpen = $bindable(false) }: Props = $props();

  const detailsId = $props.id();

  const dueFormatter = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  const ownerName = (owner: string | null) =>
    Option.getOrElse(
      callSummaryOwnerName({
        owner,
        nameOf: (handle) => Option.fromNullable(handles.get(handle)),
        reintersect: m.common_labels_reintersect(),
      }),
      () => m.calls_recap_unassigned(),
    );

  const formatDue = (due: string) => dueFormatter.format(Date.parse(`${due}T00:00:00Z`));

  const nextStepLine = ({ nextStep, target }: CallSummaryNextStepRef) => ({
    key: callDebriefRef(target),
    text: nextStep.text,
    cites: nextStep.cites,
    owner: ownerName(nextStep.owner),
    due: Option.getOrUndefined(Option.map(Option.fromNullable(nextStep.due), formatDue)),
  });

  const sectionLines = (section: CallSummarySpineSection) => {
    if (section.kind === "nextSteps") return Array.map(section.entries, nextStepLine);

    return Array.map(section.entries, ({ item, target }) => ({
      key: callDebriefRef(target),
      text: callSummaryItemText(item),
      cites: item.cites,
    }));
  };

  const spine = $derived(
    Array.map(callSummarySpine(summary), (section) => ({
      kind: section.kind,
      title: recapSectionTitle(section.kind, summary.counterpart),
      lines: sectionLines(section),
    })),
  );

  const topics = $derived(
    Array.map(summary.topics, ({ title, items }, topicIndex) => ({
      key: `t${topicIndex}`,
      title,
      lines: Array.map(items, (item, itemIndex) => ({
        key: callDebriefRef({ _tag: "item", topic: topicIndex, item: itemIndex }),
        text: callSummaryItemText(item),
        cites: item.cites,
      })),
    })),
  );

  const detailsLabel = $derived(summaryCountsLabel(summary));

  const hasDetails = $derived(detailsLabel.length > 0);
</script>

<div class="flex flex-col gap-2">
  <div class="flex flex-col gap-1">
    <h3 class="text-sm font-semibold [text-wrap:balance]">{summary.headline}</h3>
    <p class="text-sm leading-relaxed text-foreground/90 [text-wrap:pretty]">
      {summary.overview.text}
    </p>
  </div>

  {#if hasDetails}
    <button
      type="button"
      class="inline-flex w-fit cursor-pointer items-center gap-1 text-xs leading-none text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-expanded={detailsOpen}
      aria-controls={detailsId}
      onclick={() => (detailsOpen = !detailsOpen)}
    >
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform duration-200 {detailsOpen ? 'rotate-180' : ''}"
        aria-hidden="true"
      />
      {detailsOpen ? m.calls_recap_hide_details() : detailsLabel}
    </button>

    <div
      id={detailsId}
      class="call-summary-details-grid"
      class:call-summary-details-grid-open={detailsOpen}
      aria-hidden={!detailsOpen}
      inert={!detailsOpen}
    >
      <div class="min-h-0 overflow-hidden">
        <div class="call-summary-details-inner flex flex-col gap-3 pt-1">
          {#each spine as section (section.kind)}
            <CallSummarySection title={section.title} lines={section.lines} {onCite} />
          {/each}
          {#each topics as topic (topic.key)}
            <CallSummarySection title={topic.title} lines={topic.lines} {onCite} />
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .call-summary-details-grid {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 180ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .call-summary-details-grid-open {
    grid-template-rows: 1fr;
  }

  .call-summary-details-inner {
    opacity: 0;
    transform: translateY(-4px);
    transition:
      opacity 180ms cubic-bezier(0.4, 0, 0.2, 1),
      transform 180ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .call-summary-details-grid-open .call-summary-details-inner {
    opacity: 1;
    transform: translateY(0);
  }

  @media (prefers-reduced-motion: reduce) {
    .call-summary-details-grid,
    .call-summary-details-inner {
      transition: none;
    }
  }
</style>
