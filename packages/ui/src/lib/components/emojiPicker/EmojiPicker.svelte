<script lang="ts" module>
  import type { FuseIndex, FuseIndexRecords, default as FuseType } from "fuse.js";
  import Frecency from "@reintersect/frecency";
  import emojisJson from "#lib/components/emojiPicker/emojiData.json" with { type: "json" };
  import emojiIndexJson from "#lib/emojiPickerIndex.json" with { type: "json" };

  const indexMemo = { current: null } as { current: FuseIndex<Emoji> | null };
  const emojisMemo = { current: null } as { current: EmojiMartData | null };
  const emojiListMemo = { current: null } as { current: Emoji[] | null };
  const emojiFuseMemo = { current: null } as { current: FuseType<Emoji> | null };

  const getIndex = () => {
    if (indexMemo.current) return indexMemo.current as FuseIndex<Emoji>;
    const index = Fuse.parseIndex(
      emojiIndexJson as unknown as { keys: readonly string[]; records: FuseIndexRecords },
    );
    indexMemo.current = index;
    return index;
  };

  const getEmojis = () => {
    if (emojisMemo.current) return emojisMemo.current;
    const emojis = emojisJson as EmojiMartData;
    emojisMemo.current = emojis;
    return emojis;
  };

  const getEmojiList = () => {
    if (emojiListMemo.current) return emojiListMemo.current;
    const emojis = emojisJson as EmojiMartData;
    emojiListMemo.current = Object.values(emojis.emojis);
    return emojiListMemo.current;
  };

  const getEmojiFuse = () => {
    if (emojiFuseMemo.current) return emojiFuseMemo.current;
    const fuse = new Fuse(
      getEmojiList(),
      {
        keys: [
          { name: "name", weight: 1 },
          { name: "keywords", weight: 0.5 },
          { name: "emoticons", weight: 0.2 },
        ],
        shouldSort: true,
        threshold: 0.3,
        isCaseSensitive: false,
        includeScore: true,
        minMatchCharLength: 1,
      },
      getIndex(),
    );
    emojiFuseMemo.current = fuse as FuseType<Emoji>;
    return fuse;
  };

  export const emojiFrecency = new Frecency({
    key: "emoji",
  });
</script>

<script lang="ts">
  import type { Emoji, EmojiCategory, EmojiMartData } from "#lib/components/emojiPicker/types.js";
  import Fuse from "fuse.js";
  import { Debounced } from "runed";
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
    DEFAULT_COLUMN_COUNT,
    type EmojiRow,
    findCategoryRowIndex,
    getHeaderRowIndexes,
    isEmojiCategory,
    type PickerRow,
    SECTION_HEADER_HEIGHT,
  } from "#lib/components/emojiPicker/emojiPickerRows.js";
  import { getRecentEmoji, saveRecentEmoji } from "#lib/components/emojiPicker/recentEmoji.js";
  import {
    getStickySection,
    STICKY_SECTION_HANDOFF_LEAD,
  } from "#lib/components/emojiPicker/stickySection.js";
  import { Card } from "#lib/components/ui/index.js";
  import { cn } from "#lib/utils.js";

  const FALLBACK_STICKY_SECTION_TOP = 56;

  interface Props {
    emojis?: EmojiMartData;
    emojiIndex?: FuseIndex<Emoji>;
    renderInCard?: boolean;
    fullWidth?: boolean;
    onSelect?: (emoji: Emoji) => void;
  }

  const {
    emojis,
    emojiIndex,
    renderInCard = false,
    fullWidth = false,
    onSelect: onSelectProp,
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

  const fuse = $derived(
    !emojis
      ? getEmojiFuse()
      : new Fuse(
          Object.values(emojis.emojis),
          {
            keys: [
              { name: "name", weight: 1 },
              { name: "keywords", weight: 0.5 },
              { name: "emoticons", weight: 0.2 },
            ],
            shouldSort: true,
            threshold: 0.3,
            isCaseSensitive: false,
            includeScore: true,
            minMatchCharLength: 1,
          },
          emojiIndex
            ? Fuse.parseIndex(
                emojiIndex as unknown as { keys: readonly string[]; records: FuseIndexRecords },
              )
            : getIndex(),
        ),
  );

  const searchResults = $derived(
    hasDebouncedSearch ? fuse.search(debouncedSearchQuery).map((result) => result.item) : [],
  );

  const sortedSearchResults = $derived(
    emojiFrecency.sort({
      items: searchResults as Emoji[],
      searchQuery: debouncedSearchQuery,
    }),
  );

  const fallbackRecentEmoji = $derived(Object.values(emojiData.emojis).slice(0, columnCount));
  const recentEmoji = $derived(getRecentEmoji() ?? fallbackRecentEmoji);
  const pickerSections = $derived(
    hasDebouncedSearch
      ? createSearchSections(sortedSearchResults)
      : createCategorySections(emojiData, recentEmoji),
  );
  const pickerRows = $derived(createPickerRows(pickerSections, columnCount));
  const headerRowIndexes = $derived(getHeaderRowIndexes(pickerRows));

  const stickySectionTop = $derived(virtualizerStartMargin || FALLBACK_STICKY_SECTION_TOP);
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
  const activeSectionId = $derived(stickySection?.sectionId ?? null);

  $effect(() => {
    if (!virtualizerContainer) return;

    virtualizerStartMargin = virtualizerContainer.offsetTop;
  });

  $effect(() => {
    if (searchQuery === previousSearchQuery) return;

    previousSearchQuery = searchQuery;

    scrollDiv?.scrollTo({ top: 0 });
  });

  setEmojiPickerNavigationContext({
    get activeId() {
      return isSearchEmpty && isEmojiCategory(activeSectionId) ? activeSectionId : null;
    },
    scrollToCategory: (id: EmojiCategory) => {
      const rowIndex = findCategoryRowIndex(pickerRows, id);
      if (rowIndex === -1) return;

      virtualizer?.scrollToIndex(rowIndex, { align: "start", offset: -stickySectionTop });
    },
  });

  const recordEmojiSelection = (emoji: Emoji, selectionSearchQuery?: string) => {
    emojiFrecency.save({
      searchQuery: selectionSearchQuery,
      selectedId: emoji.id,
    });
    onSelectProp?.(emoji);
    saveRecentEmoji(emoji);
  };

  const handleEmojiClick = (emoji: Emoji, sectionId: EmojiRow["sectionId"]) => {
    const selectionSearchQuery = sectionId === "search" ? searchValue : undefined;
    recordEmojiSelection(emoji, selectionSearchQuery);
  };
</script>

{#if renderInCard}
  <Card.Root class="w-fit"> {@render picker()} </Card.Root>
{:else}
  {@render picker()}
{/if}

{#snippet picker()}
  <div class={pickerWidthClass}>
    <div class="flex w-full justify-around gap-2 border-b">
      {#each (emojis ?? getEmojis()).categories as category (category.id)}
        <EmojiCategoryButton id={category.id} {transition} {isSearchEmpty} />
      {/each}
    </div>
    <div class="relative">
      <div
        class={cn(
          "relative flex h-80 max-h-80 flex-col overflow-y-auto overflow-x-hidden",
          pickerWidthClass
        )}
        bind:this={scrollDiv}
        bind:clientWidth={viewportWidth}
      >
        <div class="pointer-events-none sticky top-0 z-20 h-0 overflow-visible" aria-hidden="true">
          <div
            class="h-[5.5rem] min-h-[5.5rem] w-full bg-background/70 backdrop-blur-md backdrop-saturate-150"
          ></div>
        </div>
        <EmojiSearch bind:value={searchValue} />
        {#if stickySection}
          <div
            class="pointer-events-none sticky z-40 h-0 overflow-visible"
            style={`top: ${stickySectionTop}px;`}
          >
            <div
              class="relative overflow-hidden"
              style={`height: ${SECTION_HEADER_HEIGHT + STICKY_SECTION_HANDOFF_LEAD}px;`}
            >
              <p
                class="pointer-events-none absolute left-0 top-0 px-[1rem] py-1 text-sm font-medium text-muted-foreground"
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
                onSelect={handleEmojiClick}
                row={_row}
              />
            {/snippet}
          </Virtualizer>
        </div>
      </div>
    </div>
  </div>
{/snippet}
