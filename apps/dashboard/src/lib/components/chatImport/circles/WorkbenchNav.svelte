<script lang="ts">
  import type { NavSlot } from "./workbenchView";
  import { m } from "@reintersect/copy/messages";
  import { RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Match, Option } from "effect";
  import { ListOrigin, pageScrollIO, revealWithin } from "$lib/components/pageRows";
  import { isMenuKey } from "./menuTargets";
  import NavOption from "./NavOption.svelte";
  import NewCircleDialog from "./NewCircleDialog.svelte";
  import NewCircleOption from "./NewCircleOption.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { clampIndex, entryKey, entryView, NAV_ROW_PX, navSlots, viewKey } from "./workbenchView";

  const workbench = useWorkbench();
  const { ui, dnd } = workbench;
  const id = $props.id();

  let listbox = $state<HTMLDivElement>();
  let scroller = $state<HTMLDivElement>();
  let rail = $state<HTMLDivElement>();
  let active = $state(0);
  let creating = $state(false);

  const returning = { keepActive: false };

  const sections = $derived(workbench.sections);
  const slots = $derived(navSlots(sections, workbench.editable));
  const offset = $derived(sections.top.length);
  const createIndex = $derived(offset + sections.circles.length);
  const bottomOffset = $derived(createIndex + (workbench.editable ? 1 : 0));
  const activeIndex = $derived(clampIndex(active, slots.length));
  const openKey = $derived(
    ui.searching ? undefined : Option.getOrUndefined(Option.map(workbench.view, viewKey)),
  );

  const page = $derived(workbench.page.nav);
  const origin = new ListOrigin(
    () => page,
    () => rail,
  );
  const margin = $derived(page === null ? 0 : origin.current);

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLDivElement>(() => {
    const own = scroller;
    const external = page;
    const scrollMargin = margin;
    const { circles } = sections;

    if (own === undefined || workbench.page.waiting) return null;

    const element = external ?? own;

    return {
      count: circles.length,
      getScrollElement: () => element,
      estimateSize: () => NAV_ROW_PX,
      getItemKey: (index: number) =>
        Option.match(Array.get(circles, index), { onNone: () => index, onSome: entryKey }),
      overscan: 8,
      scrollMargin,
      ...(external === null ? {} : pageScrollIO(external)),
    };
  });

  const activeCircle = $derived(activeIndex - offset);
  const activeRendered = $derived(
    slots.length > 0 &&
      (activeCircle < 0 ||
        activeCircle >= sections.circles.length ||
        Array.some(virtualizer.items, ({ index }) => index === activeCircle)),
  );

  const optionId = (index: number) => `${id}-option-${index}`;

  const slotKey = (slot: NavSlot) => (slot.kind === "create" ? slot.kind : entryKey(slot));

  const activate = (index: number) => {
    active = clampIndex(index, slots.length);

    const circleIndex = active - offset;

    if (circleIndex >= 0 && circleIndex < sections.circles.length) {
      virtualizer.scrollToIndex(circleIndex, { align: "auto" });
    } else if (active === createIndex && workbench.editable) {
      revealCreate();
    }
  };

  const revealCreate = () => {
    const own = scroller;

    if (own === undefined) return;

    if (page === null) own.scrollTop = own.scrollHeight;
    else Option.map(Option.fromNullable(own.lastElementChild), (row) => revealWithin(page, row));
  };

  const openAt = (index: number, focus: boolean) =>
    Option.map(Array.get(slots, index), (slot) => {
      active = index;
      if (slot.kind === "create") creating = true;
      else ui.open(entryView(slot), focus);
    });

  const syncActive = () => {
    if (returning.keepActive) {
      returning.keepActive = false;
      return;
    }

    activate(
      Option.getOrElse(
        Array.findFirstIndex(slots, (slot) => slotKey(slot) === openKey),
        () => activeIndex,
      ),
    );
  };

  const returnToNav = () => {
    returning.keepActive = true;
    ui.focus.toNav();
  };

  const holdActive = (index: number) => {
    active = index;
    returning.keepActive = true;
  };

  const hasMenu = (slot: NavSlot) =>
    slot.kind === "circle" && !slot.circle.isGeneral && workbench.editable;

  const menuFor = (index: number, slot: NavSlot) =>
    hasMenu(slot) ? () => holdActive(index) : undefined;

  const openMenuAt = (index: number) => {
    const nav = listbox;

    if (nav === undefined) return;

    Option.map(Array.get(slots, index), (slot) => {
      if (slot.kind !== "circle" || !hasMenu(slot)) return;

      holdActive(index);
      ui.menu.show({
        target: { kind: "circle", key: slot.circle.key },
        anchor: document.getElementById(optionId(index)) ?? nav,
        origin: nav,
      });
    });
  };

  const stepFor = (key: string) =>
    Match.value(key).pipe(
      Match.when("ArrowDown", () => Option.some(activeIndex + 1)),
      Match.when("ArrowUp", () => Option.some(activeIndex - 1)),
      Match.when("Home", () => Option.some(0)),
      Match.when("End", () => Option.some(slots.length - 1)),
      Match.orElse(() => Option.none()),
    );

  const onKeydown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;

    if (isMenuKey(event)) {
      event.preventDefault();
      openMenuAt(activeIndex);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openAt(activeIndex, true);
      return;
    }

    Option.map(stepFor(event.key), (index) => {
      event.preventDefault();
      activate(index);
    });
  };
</script>

<div
  bind:this={listbox}
  role="listbox"
  tabindex="0"
  aria-label={m.chat_import_nav_label()}
  aria-activedescendant={activeRendered ? optionId(activeIndex) : undefined}
  class="group/nav flex min-h-0 flex-1 flex-col outline-none"
  onkeydown={onKeydown}
  onfocus={syncActive}
  {@attach ui.focus.nav}
>
  {#if sections.top.length > 0}
    <div role="presentation" class="flex shrink-0 flex-col gap-0.5 border-b border-border/70 p-2">
      {#each sections.top as entry, index (entryKey(entry))}
        <NavOption
          {entry}
          id={optionId(index)}
          selected={entryKey(entry) === openKey}
          active={index === activeIndex}
          onOpen={() => openAt(index, false)}
          onMenu={menuFor(index, entry)}
        />
      {/each}
    </div>
  {/if}

  <div
    bind:this={scroller}
    role="presentation"
    class="px-2 py-1.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
    {@attach dnd.enabled && dnd.autoScroll}
  >
    <div
      bind:this={rail}
      role="presentation"
      class="relative w-full"
      style:height="{virtualizer.totalSize}px"
    >
      {#each virtualizer.items as item (item.key)}
        {@const entry = sections.circles[item.index]}
        {@const index = offset + item.index}
        {#if entry !== undefined}
          <div role="presentation" class="absolute inset-x-0" style:top="{item.start - margin}px">
            <NavOption
              {entry}
              id={optionId(index)}
              selected={entryKey(entry) === openKey}
              active={index === activeIndex}
              onOpen={() => openAt(index, false)}
              onMenu={menuFor(index, entry)}
            />
          </div>
        {/if}
      {/each}
    </div>

    {#if workbench.editable}
      <NewCircleOption
        id={optionId(createIndex)}
        active={createIndex === activeIndex}
        onStart={() => openAt(createIndex, false)}
      />
    {/if}
  </div>

  {#if sections.bottom.length > 0}
    <div role="presentation" class="flex shrink-0 flex-col gap-0.5 border-t border-border/70 p-2">
      {#each sections.bottom as entry, index (entryKey(entry))}
        <NavOption
          {entry}
          id={optionId(bottomOffset + index)}
          selected={entryKey(entry) === openKey}
          active={bottomOffset + index === activeIndex}
          onOpen={() => openAt(bottomOffset + index, false)}
        />
      {/each}
    </div>
  {/if}
</div>

{#if workbench.editable}
  <NewCircleDialog bind:open={creating} onCancelled={returnToNav} />
{/if}
