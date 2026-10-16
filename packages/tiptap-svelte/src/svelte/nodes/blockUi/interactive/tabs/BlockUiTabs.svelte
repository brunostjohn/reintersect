<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { Node } from "@tiptap/pm/model";
  import type { Attachment } from "svelte/attachments";
  import type { TabEntry } from "./entries";
  import { Render } from "@humanspeak/svelte-render";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { TabsAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    decodeAttrs,
    formatBlockNumber,
    headingLevels,
    tabsOverflow,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";
  import * as Tabs from "@reintersect/ui/components/Tabs";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { tick, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiIcon from "#svelte/nodes/blockUi/interactive/icon/BlockUiIcon.svelte";
  import { STATIC_MODE } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import { observeSize } from "#svelte/nodes/blockUi/primitives/sizeObserver.ts";
  import { BLOCK_UI_INSET_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { tabEntries } from "./entries";
  import { useTabsKeys } from "./tabsKeys";

  interface Props {
    node: Node;
    attrs: unknown;
    tabs: ReadonlyArray<unknown>;
    panels: ReadonlyArray<ComponentRenderConfig>;
  }

  const { node, attrs, tabs, panels }: Props = $props();

  const session = useIntegrationBlock();
  const tabsKeys = useTabsKeys();
  const hydration = useContentHydration();
  const live = useBlockUiLive();
  const id = $props.id();

  const TAB_LIST_INSET_PX = 4;
  const TAB_METRICS_CLASS = "gap-1.5 px-2.5 text-[13px] font-medium [&_svg]:size-3.5";
  const TAB_TRIGGER_CLASS = cn(
    "-mb-px min-h-8 min-w-0 max-w-full shrink rounded-none border-b-2 border-transparent bg-transparent py-1 text-tone-neutral shadow-none ring-offset-0 hover:text-foreground focus-visible:ring-offset-0 [@media(pointer:coarse)]:min-h-10",
    "whitespace-normal data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none",
    TAB_METRICS_CLASS,
    BLOCK_UI_INSET_FOCUS_RING_CLASS,
  );
  const level = headingLevels().section;

  const more = new MountWhileOpen(live);
  const visited = new SvelteSet<string>();
  let available = $state(0);
  let moreWidth = $state(0);
  let picked = $state(false);
  let list = $state<HTMLElement | null>(null);
  let widths = $state.raw<ReadonlyArray<number>>([]);

  const group = $derived(Option.getOrUndefined(decodeAttrs(TabsAttrsSchema, attrs)));
  const mode = $derived(session?.mode ?? STATIC_MODE);
  const entries = $derived(tabEntries(tabs, panels));
  const storeKey = $derived(tabsKeys?.().get(node) ?? `tabs:${id}`);
  const selected = $derived(session?.store.tab(storeKey) ?? entries[0]?.key);
  const measuredWidths = $derived(Array.take(widths, entries.length));
  const measured = $derived(
    available > 0 &&
      moreWidth > 0 &&
      measuredWidths.length === entries.length &&
      Array.every(measuredWidths, (width) => width > 0),
  );
  const layout = $derived(
    measured
      ? tabsOverflow({
          widths: measuredWidths,
          available: available - TAB_LIST_INSET_PX,
          selected: Option.getOrElse(
            Array.findFirstIndex(entries, (entry) => entry.key === selected),
            () => 0,
          ),
          moreWidth,
        })
      : { visible: Array.map(entries, (_, index) => index), overflow: [] },
  );
  const shown = $derived(
    Array.filterMap(layout.visible, (index) => Option.fromNullable(entries[index])),
  );
  const hidden = $derived(
    Array.filterMap(layout.overflow, (index) => Option.fromNullable(entries[index])),
  );

  const countText = (count: number) =>
    formatBlockNumber({ value: count, density: "axis", hydrated: hydration.current }).text;

  const select = (key: string) => {
    if (selected !== undefined) visited.add(selected);
    visited.add(key);
    session?.store.selectTab(storeKey, key);
  };

  const choose = (key: string) => {
    picked = true;
    select(key);
  };

  const measureTabs: Attachment<HTMLElement> = (element) => {
    const read = () => {
      const metrics = Array.map(
        Array.fromIterable(element.querySelectorAll<HTMLElement>("[data-tab-metric]")),
        (metric) => metric.offsetWidth,
      );

      widths = Array.dropRight(metrics, 1);
      moreWidth = Option.getOrElse(Array.last(metrics), () => 0);
      available = element.clientWidth;
    };

    void entries;
    untrack(read);
    if (!live.current) return;

    return observeSize(element, read);
  };

  const focusChosen = (event: Event) => {
    if (!picked) return;

    picked = false;
    event.preventDefault();
    void tick().then(() => list?.querySelector<HTMLElement>('[data-state="active"]')?.focus());
  };
</script>

{#snippet count(entry: TabEntry)}
  {#if entry.tab.count !== undefined}
    <span
      class="shrink-0 rounded-full bg-foreground/[0.07] px-1.5 text-[11px] font-medium leading-[1.6] tabular-nums text-tone-neutral"
      >{countText(entry.tab.count)}</span
    >
  {/if}
{/snippet}

{#snippet heading(entry: TabEntry)}
  {#if entry.tab.icon}
    <BlockUiIcon name={entry.tab.icon} />
  {/if}
  <BlockUiLabel labelRole="tab" text={entry.tab.label} class="min-w-0" />
  {@render count(entry)}
{/snippet}

{#if entries.length > 0 && mode.kind === "static"}
  <div class="flex min-w-0 flex-col gap-6" data-type="uiTabs">
    {#each entries as entry (entry.key)}
      <section class="flex min-w-0 flex-col gap-3" aria-labelledby={`${id}-${entry.key}`}>
        <svelte:element
          this={`h${level}`}
          id={`${id}-${entry.key}`}
          class="m-0 flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-tone-neutral [&_svg]:size-3.5"
        >
          {@render heading(entry)}
        </svelte:element>
        <Render of={entry.panel} />
      </section>
    {/each}
  </div>
{:else if entries.length > 0}
  <Tabs.Root
    value={selected}
    onValueChange={select}
    class="flex min-w-0 flex-col"
    data-type="uiTabs"
  >
    <div
      class="relative flex min-w-0 items-end border-b border-[color:var(--thread-rule,hsl(var(--border)/0.7))]"
      {@attach measureTabs}
    >
      <Tabs.List
        bind:ref={list}
        aria-label={group?.label}
        class="flex h-auto min-w-0 flex-1 items-end justify-start gap-0 rounded-none bg-transparent px-0.5 pb-0 pt-0.5"
      >
        {#each shown as entry (entry.key)}
          <Tabs.Trigger value={entry.key} class={TAB_TRIGGER_CLASS}>
            {@render heading(entry)}
          </Tabs.Trigger>
        {/each}
      </Tabs.List>
      {#if hidden.length > 0}
        {#snippet moreTrigger(props: Record<string, unknown>)}
          <button
            {...props}
            type="button"
            class={cn(TAB_TRIGGER_CLASS, "inline-flex shrink-0 items-center")}
            aria-label={m.integration_blocks_interactive_tabs_more_label({ count: hidden.length })}
          >
            <span>{m.integration_blocks_interactive_tabs_more()}</span>
            <ChevronDown aria-hidden="true" />
          </button>
        {/snippet}
        {#if live.current}
          <Dropdown.Root bind:open={more.open} onOpenChangeComplete={more.settled}>
            <Dropdown.Trigger>
              {#snippet child({ props })}
                {@render moreTrigger(props)}
              {/snippet}
            </Dropdown.Trigger>
            {#if more.mounted}
              <Dropdown.Content
                align="end"
                class="min-w-44 max-w-72"
                onCloseAutoFocus={focusChosen}
              >
                {#each hidden as entry (entry.key)}
                  <Dropdown.Item class="gap-1.5" onSelect={() => choose(entry.key)}>
                    {@render heading(entry)}
                  </Dropdown.Item>
                {/each}
              </Dropdown.Content>
            {/if}
          </Dropdown.Root>
        {:else}
          {@render moreTrigger({
            "aria-haspopup": "menu",
            onclick: openWhenLive(live, () => {
              more.open = true;
            }),
          })}
        {/if}
      {/if}
      <div
        class="pointer-events-none invisible absolute left-0 top-0 flex h-0 w-max overflow-hidden whitespace-nowrap"
        aria-hidden="true"
        inert
      >
        {#each entries as entry (entry.key)}
          <span class={cn("inline-flex shrink-0 items-center", TAB_METRICS_CLASS)} data-tab-metric>
            {#if entry.tab.icon}
              <BlockUiIcon name={entry.tab.icon} />
            {/if}
            <span>{entry.tab.label}</span>
            {@render count(entry)}
          </span>
        {/each}
        <span class={cn("inline-flex shrink-0 items-center", TAB_METRICS_CLASS)} data-tab-metric>
          <span>{m.integration_blocks_interactive_tabs_more()}</span>
          <ChevronDown aria-hidden="true" />
        </span>
      </div>
    </div>
    {#each entries as entry (entry.key)}
      <Tabs.Content value={entry.key} class="mt-0 pt-3 focus-visible:ring-offset-0">
        {#if entry.key === selected || visited.has(entry.key)}
          <Render of={entry.panel} />
        {/if}
      </Tabs.Content>
    {/each}
  </Tabs.Root>
{/if}
