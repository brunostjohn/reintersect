<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { tick, untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import NewTabMenu from "./NewTabMenu.svelte";
  import PanelTab from "./PanelTab.svelte";
  import { PanelTabDnd } from "./panelTabDnd.svelte";

  interface Props {
    core: Pick<ConversationCore, "conversationId" | "canWrite">;
    panel: ConversationPanelState;
    reorderable?: boolean;
    withNewTab?: boolean;
    dnd?: PanelTabDnd;
  }

  const { core, panel, reorderable = true, withNewTab = true, dnd: injectedDnd }: Props = $props();

  const dnd =
    untrack(() => injectedDnd) ??
    new PanelTabDnd({
      conversationId: () => core.conversationId,
      tabs: () => panel.tabs,
      enabled: () => reorderable,
      onReorder: (intent) => panel.reorder(intent),
    });

  const motion = createRowMotion(() => dnd.orderedTabs.map(({ id }) => id), { axis: "x" });

  const EDGE_MARGIN = 24;

  let scroller = $state<HTMLElement>();
  let overflowStart = $state(false);
  let overflowEnd = $state(false);

  const tabElement = (id: string | undefined) =>
    id === undefined ? null : scroller?.querySelector<HTMLElement>(`[data-tab-id="${id}"]`);

  const measureOverflow = () => {
    if (scroller === undefined) return;

    overflowStart = scroller.scrollLeft > 1;
    overflowEnd = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1;
  };

  const observeOverflow: Attachment<HTMLElement> = (node) => {
    const observer = new ResizeObserver(measureOverflow);

    observer.observe(node);

    return () => observer.disconnect();
  };

  const focusTab = (id: string) => {
    panel.activate(id);
    tabElement(id)?.focus();
  };

  const KEY_TARGETS: Record<string, (index: number, count: number) => number> = {
    ArrowLeft: (index, count) => (index - 1 + count) % count,
    ArrowRight: (index, count) => (index + 1) % count,
    Home: () => 0,
    End: (_, count) => count - 1,
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const { target } = event;

    if (!(target instanceof HTMLElement) || target.getAttribute("role") !== "tab") return;

    const id = target.dataset.tabId;
    const { tabs } = panel;
    const index = tabs.findIndex((tab) => tab.id === id);
    const nextIndex = KEY_TARGETS[event.key]?.(index, tabs.length);
    const next = nextIndex === undefined ? undefined : tabs[nextIndex];

    if (id === undefined || index === -1) return;

    if (next !== undefined) {
      event.preventDefault();
      focusTab(next.id);
      return;
    }

    if (event.key === "Delete") {
      event.preventDefault();
      panel.closeTab(id);
      void tick().then(() => tabElement(panel.activeTabId)?.focus());
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      panel.activate(id);
      panel.requestFocus();
    }
  };

  $effect(() => {
    const element = tabElement(panel.activeTabId);
    const tabCount = panel.tabs.length;

    if (element === null || element === undefined || scroller === undefined || tabCount === 0) {
      return;
    }

    untrack(() => {
      if (scroller === undefined) return;

      const start = element.offsetLeft - EDGE_MARGIN;
      const end = element.offsetLeft + element.offsetWidth + EDGE_MARGIN - scroller.clientWidth;
      const behavior = prefersReducedMotion.current ? "auto" : "smooth";

      if (start < scroller.scrollLeft) scroller.scrollTo({ left: Math.max(0, start), behavior });
      else if (end > scroller.scrollLeft) scroller.scrollTo({ left: end, behavior });

      measureOverflow();
    });
  });
</script>

<div
  data-desktop-titlebar-controls
  class="flex h-12 shrink-0 items-center gap-1 border-b border-border/70 pl-1 pr-12"
>
  {#if panel.tabsState !== "loading"}
    <div
      bind:this={scroller}
      role="tablist"
      aria-label={m.agents_panel_tabs_label()}
      aria-orientation="horizontal"
      tabindex={-1}
      class="panel-tab-strip relative flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden px-1"
      data-overflow-start={overflowStart ? "" : undefined}
      data-overflow-end={overflowEnd ? "" : undefined}
      onkeydown={handleKeyDown}
      onscroll={measureOverflow}
      {@attach observeOverflow}
      {@attach dnd.strip}
    >
      {#each dnd.orderedTabs as tab (tab.id)}
        <PanelTab {panel} {dnd} {tab} track={motion.track} />
      {/each}
    </div>
    {#if withNewTab}
      <NewTabMenu {core} {panel} />
    {/if}
  {/if}
</div>

<style>
  @property --panel-tab-fade-start {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  @property --panel-tab-fade-end {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  .panel-tab-strip {
    scrollbar-width: none;
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--panel-tab-fade-start),
      #000 calc(100% - var(--panel-tab-fade-end)),
      transparent
    );
  }

  .panel-tab-strip::-webkit-scrollbar {
    display: none;
  }

  .panel-tab-strip[data-overflow-start] {
    --panel-tab-fade-start: 24px;
  }

  .panel-tab-strip[data-overflow-end] {
    --panel-tab-fade-end: 24px;
  }
</style>
