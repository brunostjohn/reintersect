<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { SlashMenuFilter, SlashMenuSegment } from "./segments";
  import type { SlashMenuItem } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";
  import { Array } from "effect";
  import { tick } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import { SLASH_MENU_WIDTH_CLASS } from "./menuFrame.ts";
  import { MenuTextFit, MenuViewport } from "./menuLayout.svelte.ts";
  import {
    MENU_ROW_CLASS,
    MENU_ROW_DESCRIPTION_CLASS,
    MENU_ROW_ICON_CLASS,
    MENU_ROW_TEXT_CLASS,
    MENU_STRIP_CHROME_PX,
    MENU_STRIP_CLASS,
    MENU_STRIP_LINE_PX,
  } from "./menuRow.ts";
  import { menuWindow, SLASH_MENU_ROW_PX } from "./menuWindow.ts";
  import SlashMenuFilters from "./SlashMenuFilters.svelte";
  import SlashMenuRow from "./SlashMenuRow.svelte";
  import { cycleFilter, itemsInFilter, slashMenuFilters } from "./segments.ts";
  import { overflowsLine, wrappedLineCount } from "./textFit.ts";

  interface Props {
    editor: Editor;
    items: SlashMenuItem[];
    range: Range;
    menuLabel: string;
    segments?: ReadonlyArray<SlashMenuSegment>;
    onNoResultsSelect: () => void;
  }

  const { editor, items, range, menuLabel, segments = [], onNoResultsSelect }: Props = $props();

  const viewport = new MenuViewport();
  const fit = new MenuTextFit();

  let filter = $state<SlashMenuFilter>("all");
  let activeIndex = $state<number | null>(null);
  let menuElement = $state<HTMLElement>();

  const filters = $derived(slashMenuFilters(segments));
  const current = $derived(Array.contains(filters, filter) ? filter : "all");
  const visible = $derived(itemsInFilter(items, current));
  const span = $derived(
    menuWindow({
      count: visible.length,
      scrollTop: viewport.scrollTop,
      viewportHeight: viewport.height,
    }),
  );
  const highlighted = $derived(visible[activeIndex ?? 0]);
  const stripLines = $derived.by(() => {
    if (fit.current === undefined) return 0;

    const { rowWidth, stripWidth, measure } = fit.current;
    const truncated = Array.filter(visible, ({ description }) =>
      overflowsLine({ text: description, width: rowWidth, measure }),
    );

    return Math.max(
      0,
      ...Array.map(truncated, ({ description }) =>
        wrappedLineCount({ text: description, width: stripWidth, measure }),
      ),
    );
  });

  $effect(() => {
    if (visible.length === 0) {
      activeIndex = 0;
    } else if (activeIndex === null || activeIndex >= visible.length) {
      activeIndex = 0;
    }
  });

  const runCommand = (index: number) => {
    const item = visible[index];
    if (!item) return;

    item.command({ editor, range });
  };

  const selectNext = () => {
    activeIndex = visible.length === 0 ? 0 : ((activeIndex ?? -1) + 1) % visible.length;
  };

  const selectPrevious = () => {
    activeIndex =
      visible.length === 0 ? 0 : ((activeIndex ?? 0) - 1 + visible.length) % visible.length;
  };

  const selectActive = () => {
    if (visible.length === 0) onNoResultsSelect();
    else runCommand(activeIndex ?? 0);
  };

  const selectFilter = (next: SlashMenuFilter) => {
    filter = next;
    activeIndex = 0;
    viewport.toTop();
  };

  const revealActive = () => {
    const index = activeIndex ?? 0;

    viewport.reveal(
      menuElement?.querySelector<HTMLElement>(`[data-slash-row="${index}"]`) ?? null,
      index,
    );
  };

  let hotkeyHandled = false;
  const markHandled = () => {
    hotkeyHandled = true;
  };

  const suggestionHotkeys = createMultiHotkeyHandler({
    ArrowDown: () => {
      markHandled();
      selectNext();
    },
    ArrowUp: () => {
      markHandled();
      selectPrevious();
    },
    Enter: () => {
      markHandled();
      selectActive();
    },
    Tab: () => {
      markHandled();
      selectActive();
    },
    Escape: () => {
      markHandled();
      onNoResultsSelect();
    },
  });

  export const onKeyDown = ({ event }: SuggestionKeyDownProps) => {
    if (event.key === "Tab" && filters.length > 0) {
      event.preventDefault();
      selectFilter(cycleFilter({ filters, current, step: event.shiftKey ? -1 : 1 }));
      return true;
    }

    hotkeyHandled = false;
    suggestionHotkeys(event);
    if (hotkeyHandled && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      void tick().then(revealActive);
    }
    return hotkeyHandled;
  };
</script>

<div
  data-vaul-no-drag
  bind:this={menuElement}
  class={cn(COMPACT_MENU_CONTENT_CLASS, SLASH_MENU_WIDTH_CLASS, "group relative flex min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] max-h-[min(var(--suggestion-available-height,28rem),28rem)] flex-col overflow-hidden")}
  role="menu"
  aria-label={menuLabel}
  {@attach fit.track}
>
  {#if filters.length > 0}
    <SlashMenuFilters {filters} active={current} onselect={selectFilter} />
  {/if}

  <SuggestionScrollArea>
    <div aria-hidden="true" class="pointer-events-none invisible h-0 overflow-hidden">
      <div class={MENU_ROW_CLASS}>
        <span class={MENU_ROW_ICON_CLASS}></span>
        <span class={MENU_ROW_TEXT_CLASS}>
          <span data-fit-row class={cn(MENU_ROW_DESCRIPTION_CLASS, "block")}></span>
        </span>
      </div>
    </div>

    {#if visible.length === 0}
      <button
        type="button"
        role="menuitem"
        class={cn(
        "flex w-full items-center rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground outline-none transition-colors hover:bg-muted/50",
        activeIndex === 0 && "bg-muted/50 text-primary",
      )}
        onmousedown={(event) => event.preventDefault()}
        onclick={onNoResultsSelect}
        onmouseenter={() => (activeIndex = 0)}
      >
        {m.editor_slash_no_results()}
      </button>
    {:else}
      <div
        class="relative"
        style:height="{visible.length * SLASH_MENU_ROW_PX}px"
        {@attach viewport.track}
      >
        <div
          class="absolute inset-x-0 top-0 flex flex-col"
          style:transform="translateY({span.start * SLASH_MENU_ROW_PX}px)"
        >
          {#each visible.slice(span.start, span.end) as item, offset (item.key ?? item.title)}
            <SlashMenuRow
              {item}
              index={span.start + offset}
              active={activeIndex === span.start + offset}
              onrun={() => runCommand(span.start + offset)}
              onhover={() => (activeIndex = span.start + offset)}
            />
          {/each}
        </div>
      </div>
    {/if}
  </SuggestionScrollArea>

  <div aria-hidden="true" class="pointer-events-none invisible h-0 overflow-hidden">
    <p class={MENU_STRIP_CLASS}><span data-fit-strip class="block"></span></p>
  </div>

  {#if stripLines > 0 && highlighted}
    <p
      aria-hidden="true"
      class={MENU_STRIP_CLASS}
      style:min-height="{stripLines * MENU_STRIP_LINE_PX + MENU_STRIP_CHROME_PX}px"
      data-slash-strip=""
    >
      {highlighted.description}
    </p>
  {/if}
</div>
