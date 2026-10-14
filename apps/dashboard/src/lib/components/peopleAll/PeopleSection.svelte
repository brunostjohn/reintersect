<script module lang="ts">
  const PERSON_ROW_PX = 40;

  const PERSON_TWO_LINE_ROW_PX = 56;
</script>

<script lang="ts">
  import type { PersonRowLine } from "./peopleAllRows";
  import type { PeopleSectionKey } from "./personRanking";
  import type { NamedPeopleSignal } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn, useIsPhone } from "@reintersect/ui";
  import { Array } from "effect";
  import { CollapseMount, PageVirtualRows } from "$lib/components/pageRows";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { testIdProps } from "$lib/utils";
  import PersonListRow from "./PersonListRow.svelte";
  import { rowLine } from "./peopleAllRows";

  interface Props {
    sectionKey: PeopleSectionKey;
    signals: ReadonlyArray<NamedPeopleSignal>;
    now: number;
    localTimes: boolean;
    selecting: boolean;
    selected: ReadonlyMap<string, NamedPeopleSignal>;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    onToggleSelect: (signal: NamedPeopleSignal) => void;
  }

  interface PersonEntry {
    readonly signal: NamedPeopleSignal;
    readonly line: PersonRowLine;
  }

  const {
    sectionKey,
    signals,
    now,
    localTimes,
    selecting,
    selected,
    expanded,
    onExpandedChange,
    onToggleSelect,
  }: Props = $props();

  const LABELS: Record<PeopleSectionKey, () => string> = {
    needsYou: m.people_all_section_needs_you,
    recent: m.people_all_section_recent,
    quiet: m.people_all_section_quiet,
    everyone: m.people_all_section_everyone,
  };

  const appShell = useAppShellContext();
  const phone = useIsPhone();
  const quietRows = new CollapseMount(() => expanded);

  let toggled = $state(false);

  const collapsible = $derived(sectionKey === "quiet");
  const headingId = $derived(`people-section-${sectionKey}`);
  const entries = $derived(
    Array.map(
      signals,
      (signal): PersonEntry => ({ signal, line: rowLine({ signal, section: sectionKey, now }) }),
    ),
  );

  const estimate = ({ line }: PersonEntry) =>
    phone.current && line.kind !== "none" ? PERSON_TWO_LINE_ROW_PX : PERSON_ROW_PX;

  const setExpanded = (next: boolean) => {
    toggled = true;
    onExpandedChange(next);
  };
</script>

{#snippet rows()}
  <PageVirtualRows
    rows={entries}
    key={({ signal }) => signal.personId}
    {estimate}
    scroller={appShell.mainContent}
  >
    {#snippet row({ signal, line })}
      <PersonListRow
        section={sectionKey}
        {signal}
        {line}
        {now}
        {localTimes}
        {selecting}
        selected={selected.has(signal.personId)}
        {onToggleSelect}
      />
    {/snippet}
  </PageVirtualRows>
{/snippet}

<section
  aria-labelledby={headingId}
  class="flex flex-col gap-1"
  {...testIdProps(`peopleSection-${sectionKey}`)}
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
          {expanded ? m.people_all_hide_quiet() : m.people_all_show_quiet({ count: signals.length })}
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
  {:else}
    {@render rows()}
  {/if}
</section>
