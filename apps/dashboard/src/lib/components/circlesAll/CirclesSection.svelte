<script module lang="ts">
  const CIRCLE_ROW_PX = 40;

  const CIRCLE_TWO_LINE_ROW_PX = 56;
</script>

<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import type { CircleSectionKey } from "./circleRanking";
  import type { CircleRowLine } from "./circlesAllRows";
  import type { CirclesAllSignal } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, useIsPhone } from "@reintersect/ui";
  import { Array } from "effect";
  import { CollapseMount, PageVirtualRows } from "$lib/components/pageRows";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { testIdProps } from "$lib/utils";
  import CircleListRow from "./CircleListRow.svelte";
  import { rowLine } from "./circlesAllRows";

  interface Props {
    sectionKey: CircleSectionKey;
    signals: ReadonlyArray<CirclesAllSignal>;
    connectPeers: ReadonlyMap<string, OwnConnectPeer>;
    now: number;
    selecting: boolean;
    selectedIds: ReadonlySet<string>;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    onToggleSelect: (teamId: string) => void;
  }

  interface CircleEntry {
    readonly signal: CirclesAllSignal;
    readonly line: CircleRowLine;
  }

  const {
    sectionKey,
    signals,
    connectPeers,
    now,
    selecting,
    selectedIds,
    expanded,
    onExpandedChange,
    onToggleSelect,
  }: Props = $props();

  const appShell = useAppShellContext();
  const phone = useIsPhone();
  const quietRows = new CollapseMount(() => expanded);

  let toggled = $state(false);

  const LABELS: Record<CircleSectionKey, () => string> = {
    needsYou: m.circles_all_section_needs_you,
    active: m.circles_all_section_active,
    quiet: m.circles_all_section_quiet,
    external: m.connect_sidebar_section_external,
    discover: m.circles_all_section_discover,
  };

  const collapsible = $derived(sectionKey === "quiet");
  const headingId = $derived(`circles-section-${sectionKey}`);
  const entries = $derived(
    Array.map(signals, (signal): CircleEntry => ({ signal, line: rowLine(signal, undefined) })),
  );

  const estimate = ({ line }: CircleEntry) =>
    phone.current && line.kind !== "none" ? CIRCLE_TWO_LINE_ROW_PX : CIRCLE_ROW_PX;

  const setExpanded = (next: boolean) => {
    toggled = true;
    onExpandedChange(next);
  };
</script>

{#snippet rows()}
  <PageVirtualRows
    rows={entries}
    key={({ signal }) => signal.teamId}
    {estimate}
    scroller={appShell.mainContent}
  >
    {#snippet row({ signal, line })}
      <CircleListRow
        {signal}
        {line}
        {now}
        {selecting}
        selected={selectedIds.has(signal.teamId)}
        connectPeer={connectPeers.get(signal.teamId)}
        {onToggleSelect}
      />
    {/snippet}
  </PageVirtualRows>
{/snippet}

<section
  aria-labelledby={headingId}
  class="flex flex-col gap-1"
  {...testIdProps(`circlesSection-${sectionKey}`)}
>
  <div class="flex h-8 items-center gap-2">
    <h2 id={headingId} class="text-xs font-semibold uppercase text-muted-foreground">
      {LABELS[sectionKey]()}
    </h2>
    <span class="text-xs tabular-nums text-muted-foreground">{signals.length}</span>
    {#if collapsible}
      <button
        type="button"
        class="-mr-2 ml-auto flex h-7 items-center gap-1 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        aria-expanded={expanded}
        onclick={() => setExpanded(!expanded)}
      >
        <span>
          {expanded ? m.circles_all_hide_quiet() : m.circles_all_show_quiet({ count: signals.length })}
        </span>
        <ChevronDown
          class={cn("size-3.5 transition-transform motion-reduce:transition-none", !expanded && "-rotate-90")}
        />
      </button>
    {/if}
  </div>
  {#if collapsible}
    <Collapsible.Root open={expanded} onOpenChange={setExpanded} class="contents">
      <Collapsible.Content
        class={cn(
          "-mx-3 overflow-hidden px-3",
          toggled &&
            "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none",
        )}
      >
        {#if quietRows.mounted}
          {@render rows()}
        {/if}
      </Collapsible.Content>
    </Collapsible.Root>
  {:else if signals.length > 0}
    {@render rows()}
  {/if}
</section>
