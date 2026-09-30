<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type {
    RecapCall,
    RecapListTarget,
    RecapListView,
    RecapPane,
    RecapPanelControls,
    RecapPanelMode,
    RecapPanelOpen,
    RecapPanelVia,
    RecapPaneProps,
    RecapSummarySlots,
    RecapSummaryView,
    RecapWorkspace,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { watch } from "runed";
  import { onMount, tick, untrack } from "svelte";
  import { on } from "svelte/events";
  import { MediaQuery } from "svelte/reactivity";
  import RecapHeader from "./RecapHeader.svelte";
  import RecapLists from "./RecapLists.svelte";
  import RecapPanel from "./RecapPanel.svelte";
  import RecapPanelLinks from "./RecapPanelLinks.svelte";
  import RecapProgress from "./RecapProgress.svelte";
  import RecapSummary from "./RecapSummary.svelte";
  import { RecapDock } from "./recapDock.svelte";
  import { readThenWrite } from "./recapFrame";
  import { slideColumn } from "./recapPanelMotion";

  const DOCK_MIN_PX = 960;
  const FOREIGN_LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

  interface Props extends RecapSummarySlots {
    call: RecapCall;
    citeTimes: ReadonlyMap<number, number>;
    heading?: string;
    workspace?: RecapWorkspace;
    initialPane?: RecapPane;
    focusSeq?: number;
    focusMessageId?: string;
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
    footer?: Snippet;
    transcriptPane?: Snippet<[RecapPaneProps]>;
    chatPane?: Snippet<[RecapPaneProps]>;
  }

  const {
    call,
    citeTimes,
    heading,
    workspace,
    initialPane = "summary",
    focusSeq,
    focusMessageId,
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
  const focus: { opener: HTMLElement | null } = { opener: null };

  const seqTarget = (seq: number | undefined): RecapListTarget | null =>
    seq === undefined ? null : { key: String(seq) };

  const messageTarget = (id: string | undefined): RecapListTarget | null =>
    id === undefined ? null : { key: id };

  const panelOf = (pane: RecapPane) => (pane === "summary" ? null : pane);

  const firstPanel = (): RecapListView | null => {
    if (transcriptPane === undefined || chatPane === undefined) return null;
    if (focusSeq !== undefined) return "transcript";
    if (focusMessageId !== undefined) return "chat";

    return panelOf(initialPane);
  };

  let panel = $state<RecapListView | null>(untrack(firstPanel));
  let shown = $state<RecapListView | null>(untrack(() => panel));
  let instance = $state(0);
  let entering = $state(false);
  let transcriptTarget = $state<RecapListTarget | null>(untrack(() => seqTarget(focusSeq)));
  let chatTarget = $state<RecapListTarget | null>(untrack(() => messageTarget(focusMessageId)));
  let width = $state(0);
  let root = $state<HTMLDivElement>();
  let frame = $state<HTMLDivElement>();
  let column = $state<HTMLDivElement>();
  let panelElement = $state<HTMLElement>();
  let panelView = $state<ReturnType<typeof RecapPanel>>();

  const measured = $derived(width > 0);
  const docked = $derived(!measured || width >= DOCK_MIN_PX);
  const mode = $derived<RecapPanelMode>(docked ? "dock" : "sheet");
  const modal = $derived(panel !== null && mode === "sheet");
  const motion = $derived(measured && !reducedMotion.current);
  const waiting = $derived(call.status === "open" || call.status === "transcribing");
  const topPad = $derived(cn("pt-4 sm:pt-6 lg:pt-8", breadcrumbs && "lg:pt-2"));

  const dock = new RecapDock(() => ({
    active: measured && docked && panel !== null,
    scroller: pageScroller,
    frame,
  }));

  const trackWidth: Attachment<HTMLDivElement> = (node) => {
    const cancel = readThenWrite(() => {
      const next = node.clientWidth;

      return () => {
        width = next;
      };
    });
    const observer = new ResizeObserver(([entry]) => {
      if (entry) ({ width } = entry.contentRect);
    });

    observer.observe(node);

    return () => {
      cancel();
      observer.disconnect();
    };
  };

  const focusedWithin = () => {
    const active = document.activeElement;

    return active instanceof HTMLElement && root?.contains(active) ? active : null;
  };

  const open = async (next: RecapListView, via: RecapPanelVia) => {
    if (transcriptPane === undefined || chatPane === undefined) return;

    const opening = panel === null;

    if (opening) focus.opener = focusedWithin();
    if (opening && shown !== null) instance += 1;

    const slide = opening && motion && docked ? slideColumn(column) : () => undefined;

    entering = opening && motion;
    panel = next;
    shown = next;
    await tick();
    slide();

    if (!opening) return;

    onPanelOpen?.({ view: next, via });

    if (via === "button" || mode === "sheet") panelView?.focusTabs();
  };

  const close = async () => {
    if (panel === null) return;

    const restore = mode === "sheet" || panelElement?.contains(document.activeElement) === true;
    const slide = motion && docked ? slideColumn(column) : () => undefined;
    const leaving = instance;

    panel = null;
    transcriptTarget = null;
    chatTarget = null;
    onPaneChange?.("summary");

    const exited = panelView?.exit(motion);

    slide();
    if (restore && focus.opener?.isConnected) focus.opener.focus({ preventScroll: true });

    await exited;

    if (panel === null && instance === leaving) shown = null;
  };

  const reveal = (next: RecapListView) => {
    if (panel === next) return;

    onPaneChange?.(next);
    void open(next, "button");
  };

  const toggle = (next: RecapListView) => {
    if (panel === next) void close();
    else reveal(next);
  };

  const controls: RecapPanelControls = {
    get panel() {
      return panel;
    },
    open: reveal,
  };

  const show = (next: RecapListView) => {
    panel = next;
    shown = next;
  };

  const select = (next: RecapListView) => {
    show(next);
    onPaneChange?.(next);
  };

  const cite = (seq: number) => {
    transcriptTarget = seqTarget(seq);
    onCite?.(seq);
    void open("transcript", "timestamp");
  };

  const foreignLayer = (target: EventTarget | null) =>
    target instanceof Element &&
    target.closest(FOREIGN_LAYERS) !== null &&
    panelElement?.contains(target) !== true;

  onMount(() => {
    if (panel !== null) onPanelOpen?.({ view: panel, via: "permalink" });
  });

  $effect(() => {
    if (panel === null) return;

    return on(window, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || foreignLayer(event.target)) return;

      event.preventDefault();
      void close();
    });
  });

  watch(
    () => initialPane,
    (next) => {
      const requested = panelOf(next);

      if (requested === null) void close();
      else void open(requested, "permalink");
    },
    { lazy: true },
  );

  watch(
    () => focusSeq,
    (seq) => {
      if (seq === undefined) return;
      if (transcriptTarget?.key !== String(seq)) transcriptTarget = seqTarget(seq);

      if (panel === "transcript") return;
      if (panel === null) void open("transcript", "permalink");
      else show("transcript");
    },
    { lazy: true },
  );

  watch(
    () => focusMessageId,
    (id) => {
      if (id === undefined) return;
      if (chatTarget?.key !== id) chatTarget = messageTarget(id);

      if (panel === "chat") return;
      if (panel === null) void open("chat", "permalink");
      else show("chat");
    },
    { lazy: true },
  );
</script>

{#snippet headerActions()}
  {@render actions?.(controls)}
{/snippet}

{#snippet headerLinks()}
  <RecapPanelLinks {panel} controls={panelId} onToggle={toggle} />
{/snippet}

<div bind:this={root} class="flex min-h-full w-full flex-1 flex-col" {@attach trackWidth}>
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
          trail={breadcrumbs === undefined}
          actions={actions ? headerActions : undefined}
          links={transcriptPane && chatPane ? headerLinks : undefined}
        />

        <section aria-label={m.calls_recap_call_summary_label()} class="min-w-0">
          {#if call.status === "ready" && call.summary}
            <RecapSummary
              {call}
              summary={call.summary}
              times={citeTimes}
              onCite={transcriptPane && chatPane ? cite : undefined}
              workspaceName={workspace?.name}
              {view}
              {onViewChange}
              {lede}
              {annotation}
              {extraRows}
              {extraRowKinds}
            />
          {:else if call.status !== "ready"}
            <RecapProgress
              status={call.status}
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

    {#if shown !== null && transcriptPane && chatPane}
      {#key instance}
        <RecapPanel
          bind:this={panelView}
          bind:element={panelElement}
          id={panelId}
          {mode}
          animate={entering}
          dockTop={dock.top}
          dockHeight={dock.height}
          dockClass={topPad}
          onClose={() => void close()}
        >
          <RecapLists
            view={shown}
            {mode}
            {waiting}
            {transcriptTarget}
            {chatTarget}
            onView={select}
            onClose={() => void close()}
            {transcriptPane}
            {chatPane}
          />
        </RecapPanel>
      {/key}
    {/if}
  </div>
</div>
