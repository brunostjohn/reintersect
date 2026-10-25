<script lang="ts">
  import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
  import type { Snippet } from "svelte";
  import type {
    RecapCall,
    RecapCallNoun,
    RecapPane,
    RecapPanelControls,
    RecapPanelMode,
    RecapPanelOpen,
    RecapPaneProps,
    RecapSummarySlots,
    RecapSummaryView,
    RecapWorkspace,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import RecapHeader from "./RecapHeader.svelte";
  import RecapLists from "./RecapLists.svelte";
  import RecapPanel from "./RecapPanel.svelte";
  import RecapPanelLinks from "./RecapPanelLinks.svelte";
  import RecapProgress from "./RecapProgress.svelte";
  import RecapSummary from "./RecapSummary.svelte";
  import { RecapDock } from "./recapDock.svelte";
  import { RecapPanelState } from "./recapPanelState.svelte";
  import { trackWidth } from "./recapWidth";

  const DOCK_MIN_PX = 960;

  interface Props extends RecapSummarySlots {
    call: RecapCall;
    citeTimes: ReadonlyMap<number, number>;
    heading?: string;
    workspace?: RecapWorkspace;
    noun?: RecapCallNoun;
    initialPane?: RecapPane;
    focusSeq?: number;
    focusMessageId?: string;
    focusItem?: CallSummaryTarget;
    view?: RecapSummaryView;
    pageScroller: HTMLElement | null;
    retrying?: boolean;
    onRetrySummary?: () => void;
    onCite?: (seq: number) => void;
    onPaneChange?: (pane: RecapPane) => void;
    onPanelOpen?: (open: RecapPanelOpen) => void;
    onViewChange?: (view: RecapSummaryView) => void;
    breadcrumbs?: Snippet;
    actions?: Snippet<[RecapPanelControls]>;
    reason?: Snippet;
    footer?: Snippet;
    transcriptPane?: Snippet<[RecapPaneProps]>;
    chatPane?: Snippet<[RecapPaneProps]>;
  }

  const {
    call,
    citeTimes,
    heading,
    workspace,
    noun = "call",
    initialPane = "summary",
    focusSeq,
    focusMessageId,
    focusItem,
    view,
    pageScroller,
    retrying = false,
    onRetrySummary,
    onCite,
    onPaneChange,
    onPanelOpen,
    onViewChange,
    breadcrumbs,
    actions,
    reason,
    footer,
    transcriptPane,
    chatPane,
    lede,
    annotation,
    extraRows,
    extraRowKinds,
  }: Props = $props();

  const uid = $props.id();
  const panelId = `recap-panel-${uid}`;
  const reducedMotion = new MediaQuery("(prefers-reduced-motion: reduce)");

  let width = $state(0);
  let root = $state<HTMLDivElement>();
  let frame = $state<HTMLDivElement>();
  let column = $state<HTMLDivElement>();

  const measured = $derived(width > 0);
  const docked = $derived(!measured || width >= DOCK_MIN_PX);
  const mode = $derived<RecapPanelMode>(docked ? "dock" : "sheet");
  const motion = $derived(measured && !reducedMotion.current);
  const waiting = $derived(call.status === "open" || call.status === "transcribing");
  const topPad = $derived(cn("pt-4 sm:pt-6 lg:pt-8", breadcrumbs && "lg:pt-2"));

  const panels = new RecapPanelState(
    untrack(() => ({ pane: initialPane, focusSeq, focusMessageId })),
    () => ({
      available: transcriptPane !== undefined && chatPane !== undefined,
      motion,
      docked,
      sheet: mode === "sheet",
      root,
      column,
      onPanelOpen,
      onPaneChange,
      onCite,
    }),
  );

  const modal = $derived(panels.panel !== null && mode === "sheet");

  const dock = new RecapDock(() => ({
    active: measured && docked && panels.panel !== null,
    scroller: pageScroller,
    frame,
  }));

  const controls: RecapPanelControls = {
    get panel() {
      return panels.panel;
    },
    open: panels.reveal,
  };

  watch(
    () => initialPane,
    (next) => panels.request(next),
    { lazy: true },
  );

  watch(
    () => focusSeq,
    (seq) => {
      if (seq !== undefined) panels.focusTranscript(seq);
    },
    { lazy: true },
  );

  watch(
    () => focusMessageId,
    (id) => {
      if (id !== undefined) panels.focusChat(id);
    },
    { lazy: true },
  );

  watch(
    () => focusItem,
    (target) => {
      if (target !== undefined && modal) void panels.close();
    },
    { lazy: true },
  );
</script>

{#snippet headerActions()}
  {@render actions?.(controls)}
{/snippet}

{#snippet headerLinks()}
  <RecapPanelLinks panel={panels.panel} controls={panelId} onToggle={panels.toggle} />
{/snippet}

<div
  bind:this={root}
  class="flex min-h-full w-full flex-1 flex-col"
  {@attach trackWidth((next) => (width = next))}
>
  <div
    bind:this={frame}
    class="relative flex w-full flex-1 justify-center gap-10 px-4 sm:px-6 lg:px-8"
  >
    <div
      bind:this={column}
      inert={modal}
      class={cn(
        "@container/recap flex min-w-0 max-w-[46rem] flex-1 flex-col pb-4 sm:pb-6 lg:pb-8",
        topPad,
      )}
    >
      {#if breadcrumbs}
        <div class="pb-6 sm:pb-7">
          {@render breadcrumbs()}
        </div>
      {/if}

      <div class="flex flex-1 flex-col gap-6">
        <RecapHeader
          {call}
          {heading}
          {workspace}
          {noun}
          trail={breadcrumbs === undefined}
          actions={actions ? headerActions : undefined}
          links={transcriptPane && chatPane ? headerLinks : undefined}
          {reason}
        />

        <section aria-label={m.calls_recap_call_summary_label({ noun })} class="min-w-0">
          {#if call.status === "ready" && call.summary}
            <RecapSummary
              {call}
              summary={call.summary}
              times={citeTimes}
              onCite={transcriptPane && chatPane ? panels.cite : undefined}
              workspaceName={workspace?.name}
              {view}
              focus={focusItem}
              {onViewChange}
              {lede}
              {annotation}
              {extraRows}
              {extraRowKinds}
            />
          {:else if call.status !== "ready"}
            <RecapProgress
              status={call.status}
              {noun}
              deletedBy={call.deletedBy}
              {retrying}
              onRetry={onRetrySummary}
            />
          {/if}
        </section>

        {#if footer}
          <footer class="mt-6 border-t border-border/70 pt-8">
            {@render footer()}
          </footer>
        {/if}
      </div>
    </div>

    {#if panels.shown !== null && transcriptPane && chatPane}
      {#key panels.instance}
        <RecapPanel
          bind:this={panels.view}
          bind:element={panels.element}
          id={panelId}
          {mode}
          animate={panels.entering}
          dockTop={dock.top}
          dockHeight={dock.height}
          dockClass={topPad}
          onClose={() => void panels.close()}
        >
          <RecapLists
            view={panels.shown}
            {mode}
            {waiting}
            transcriptTarget={panels.transcriptTarget}
            chatTarget={panels.chatTarget}
            onView={panels.select}
            onClose={() => void panels.close()}
            {transcriptPane}
            {chatPane}
          />
        </RecapPanel>
      {/key}
    {/if}
  </div>
</div>
