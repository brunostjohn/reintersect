<script lang="ts" module>
  import Frecency from "@reintersect/frecency";

  export const emojiFrecency = new Frecency({
    key: "emoji",
  });
</script>

<script lang="ts">
  import type { FuseIndex } from "fuse.js";
  import type {
    CustomEmojiPickerProps,
    Emoji,
    EmojiMartData,
    PickerCategoryId,
    PickerCell,
  } from "#lib/components/emojiPicker/types.js";
  import { Debounced } from "runed";
  import { flushSync } from "svelte";
  import { crossfade, fade } from "svelte/transition";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import EmojiCategoryButton from "#lib/components/emojiPicker/EmojiCategoryButton.svelte";
  import EmojiPickerVirtualList from "#lib/components/emojiPicker/EmojiPickerVirtualList.svelte";
  import EmojiSearch from "#lib/components/emojiPicker/EmojiSearch.svelte";
  import { setEmojiPickerNavigationContext } from "#lib/components/emojiPicker/emojiPickerContext.js";
  import {
    COMPACT_COLUMN_COUNT,
    COMPACT_PICKER_WIDTH,
    createCategorySections,
    createPickerRows,
    createSearchSections,
    customPickerCell,
    DEFAULT_COLUMN_COUNT,
    findCategoryRowIndex,
    firstCustomSectionId,
    getHeaderRowIndexes,
    type PickerRow,
    type PickerSectionId,
    SECTION_HEADER_HEIGHT,
    standardPickerCell,
    toPickerCategoryId,
  } from "#lib/components/emojiPicker/emojiPickerRows.js";
  import {
    createCustomEmojiFuse,
    createEmojiFuse,
    getEmojiFuse,
    getEmojis,
    searchCustomEmoji,
  } from "#lib/components/emojiPicker/emojiSearch.js";
  import {
    getRecentEmoji,
    resolveRecentEmoji,
    saveRecentEmoji,
  } from "#lib/components/emojiPicker/recentEmoji.js";
  import {
    getStickySection,
    STICKY_SECTION_HANDOFF_LEAD,
  } from "#lib/components/emojiPicker/stickySection.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import { cn } from "#lib/utils.js";

  const FALLBACK_STICKY_SECTION_TOP = 56;

  interface Props {
    emojis?: EmojiMartData;
    emojiIndex?: FuseIndex<Emoji>;
    renderInCard?: boolean;
    fullWidth?: boolean;
    anchoredHeader?: boolean;
    onSelect?: (emoji: Emoji) => void;
    customEmoji?: CustomEmojiPickerProps;
  }

  const {
    emojis,
    emojiIndex,
    renderInCard = false,
    fullWidth = false,
    anchoredHeader = false,
    onSelect: onSelectProp,
    customEmoji,
  }: Props = $props();

  const fillsContainer = $derived(fullWidth || renderInCard);
  const pickerWidthClass = $derived(fillsContainer ? "w-full" : "w-[21.5rem]");

  let scrollDiv: HTMLDivElement | null = $state(null);
  let virtualizerContainer: HTMLDivElement | null = $state(null);
  let virtualizerInstance = $state<unknown>();
  let viewportWidth = $state(0);
  let scrollOffset = $state(0);
  let virtualizerStartMargin = $state(0);
  let previousSearchQuery = $state("");
  const virtualizer = $derived(virtualizerInstance as VirtualizerHandle | undefined);

  const transition = crossfade({ fallback: (e) => fade(e, { duration: 100 }) });

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, 100);
  const searchQuery = $derived(searchValue.trim());
  const debouncedSearchQuery = $derived(debouncedSearchValue.current.trim());
  const isSearchEmpty = $derived(!searchQuery.length);
  const hasDebouncedSearch = $derived(debouncedSearchQuery.length > 0);
  const emojiData = $derived(emojis ?? getEmojis());
  const columnCount = $derived(
    fillsContainer && viewportWidth > 0 && viewportWidth < COMPACT_PICKER_WIDTH
      ? COMPACT_COLUMN_COUNT
      : DEFAULT_COLUMN_COUNT,
  );

  const fuse = $derived(emojis ? createEmojiFuse({ emojis, emojiIndex }) : getEmojiFuse());
  const searchResults = $derived(
    hasDebouncedSearch ? fuse.search(debouncedSearchQuery).map((result) => result.item) : [],
  );
  const sortedSearchResults = $derived(
    emojiFrecency.sort({
      items: searchResults,
      searchQuery: debouncedSearchQuery,
    }),
  );

  const customSections = $derived(customEmoji?.sections ?? []);
  const customItems = $derived(customSections.flatMap((section) => section.items));
  const customItemsById = $derived(new Map(customItems.map((item) => [item.id, item])));
  const customFuse = $derived(createCustomEmojiFuse(customItems));
  const customMatches = $derived(
    hasDebouncedSearch ? searchCustomEmoji(customFuse, debouncedSearchQuery) : [],
  );

  const resolvedRecentCells = $derived(
    resolveRecentEmoji(getRecentEmoji() ?? [], { standard: emojiData, custom: customItemsById }),
  );
  const recentCells = $derived(
    resolvedRecentCells.length > 0
      ? resolvedRecentCells
      : Object.values(emojiData.emojis).slice(0, columnCount).map(standardPickerCell),
  );
  const pickerSections = $derived(
    hasDebouncedSearch
      ? createSearchSections([
          ...customMatches.map(customPickerCell),
          ...sortedSearchResults.map(standardPickerCell),
        ])
      : createCategorySections(emojiData, recentCells, customSections),
  );
  const pickerRows = $derived(createPickerRows(pickerSections, columnCount));
  const headerRowIndexes = $derived(getHeaderRowIndexes(pickerRows));

  const stickySectionTop = $derived(
    virtualizerStartMargin || (anchoredHeader ? 0 : FALLBACK_STICKY_SECTION_TOP),
  );
  const stickyRowOffset = $derived(scrollOffset);
  const stickySection = $derived.by(() => {
    if (!virtualizer) return null;
    const virtualizerHandle = virtualizer;

    return getStickySection({
      getItemOffset: (index) => virtualizerHandle.getItemOffset(index),
      headerRowIndexes,
      rows: pickerRows,
      scrollOffset: stickyRowOffset,
    });
  });
  const activeCategoryId = $derived(toPickerCategoryId(stickySection?.sectionId ?? null));

  $effect(() => {
    if (!virtualizerContainer) return;

    virtualizerStartMargin = anchoredHeader ? 0 : virtualizerContainer.offsetTop;
  });

  $effect(() => {
    if (searchQuery === previousSearchQuery) return;

    previousSearchQuery = searchQuery;

    scrollDiv?.scrollTo({ top: 0 });
  });

  setEmojiPickerNavigationContext({
    get activeId() {
      return isSearchEmpty ? activeCategoryId : null;
    },
    scrollToCategory: (id: PickerCategoryId) => {
      flushSync(() => {
        searchValue = "";
        debouncedSearchValue.setImmediately("");
      });

      const sectionId = id === "custom" ? firstCustomSectionId(pickerRows) : id;
      if (sectionId === null) return;

      const rowIndex = findCategoryRowIndex(pickerRows, sectionId);
      if (rowIndex === -1) return;

      virtualizer?.scrollToIndex(rowIndex, { align: "start", offset: -stickySectionTop });
    },
  });

  const handleCellClick = (cell: PickerCell, sectionId: PickerSectionId) => {
    switch (cell.kind) {
      case "standard":
        emojiFrecency.save({
          searchQuery: sectionId === "search" ? searchValue : undefined,
          selectedId: cell.emoji.id,
        });
        onSelectProp?.(cell.emoji);
        saveRecentEmoji({ kind: "standard", id: cell.emoji.id });
        return;
      case "custom":
        customEmoji?.onSelect(cell.item);
        saveRecentEmoji({ kind: "custom", id: cell.item.id });
        return;
      case "add":
        customEmoji?.onAdd?.(cell.source);
        return;
    }
  };
</script>

{#if renderInCard}
  <Card.Root class="w-fit"> {@render picker()} </Card.Root>
{:else}
  {@render picker()}
{/if}

{#snippet picker()}
  <div
    class={cn(
      pickerWidthClass,
      anchoredHeader && "flex h-[22.25rem] max-h-full min-h-0 flex-1 flex-col",
    )}
  >
    {#if anchoredHeader}
      <div class="shrink-0">
        <EmojiSearch bind:value={searchValue} />
      </div>
    {/if}
    <div class={cn("flex w-full justify-around border-b", anchoredHeader && "h-9 shrink-0")}>
      {#if customEmoji}
        <EmojiCategoryButton id="custom" {transition} {isSearchEmpty} />
      {/if}
      {#each emojiData.categories as category (category.id)}
        <EmojiCategoryButton id={category.id} {transition} {isSearchEmpty} />
      {/each}
    </div>
    <div class={cn("relative", anchoredHeader && "min-h-0 flex-1")}>
      <div
        class={cn(
          "relative flex flex-col overflow-y-auto overflow-x-hidden",
          anchoredHeader ? "h-full max-h-full min-h-0" : "h-80 max-h-80",
          pickerWidthClass
        )}
        bind:this={scrollDiv}
        bind:clientWidth={viewportWidth}
      >
        {#if !anchoredHeader}
          <div
            class="pointer-events-none sticky top-0 z-20 h-0 overflow-visible"
            aria-hidden="true"
          >
            <div
              class="h-[5.5rem] min-h-[5.5rem] w-full bg-background/70 backdrop-blur-md backdrop-saturate-150"
            ></div>
          </div>
          <div class="sticky top-0 z-30">
            <EmojiSearch bind:value={searchValue} />
          </div>
        {/if}
        {#if stickySection}
          <div
            class="pointer-events-none sticky z-40 h-0 overflow-visible"
            style={`top: ${stickySectionTop}px;`}
          >
            <div
              class={cn("relative overflow-hidden", anchoredHeader && "bg-background")}
              style:height={anchoredHeader ? undefined : `${SECTION_HEADER_HEIGHT + STICKY_SECTION_HANDOFF_LEAD}px`}
            >
              <p
                class={cn("pointer-events-none left-0 top-0 px-[1rem] py-1 text-sm font-medium text-muted-foreground", anchoredHeader ? "relative" : "absolute")}
                style={`transform: translateY(${stickySection.pushOffset}px);`}
              >
                {stickySection.label}
              </p>
              {#if stickySection.incoming}
                <p
                  class="pointer-events-none absolute left-0 top-0 px-[1rem] py-1 text-sm font-medium text-muted-foreground"
                  style={`transform: translateY(${stickySection.incoming.offset}px);`}
                >
                  {stickySection.incoming.label}
                </p>
              {/if}
            </div>
          </div>
        {/if}
        <div bind:this={virtualizerContainer}>
          <Virtualizer
            bind:this={virtualizerInstance}
            data={pickerRows}
            getKey={(row: PickerRow) => row.key}
            scrollRef={scrollDiv ?? undefined}
            startMargin={virtualizerStartMargin}
            bufferSize={216}
            keepMounted={headerRowIndexes}
            onscroll={(offset: number) => (scrollOffset = offset)}
          >
            {#snippet children(_row: PickerRow)}
              <EmojiPickerVirtualList
                {columnCount}
                fullWidth={fillsContainer}
                onSelect={handleCellClick}
                row={_row}
              />
            {/snippet}
          </Virtualizer>
        </div>
      </div>
    </div>
  </div>
{/snippet}
