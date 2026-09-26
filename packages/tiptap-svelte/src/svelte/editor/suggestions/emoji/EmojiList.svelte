<script lang="ts">
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import type {
    CustomEmojiSuggestionItem,
    EmojiSuggestionItem,
    StandardEmojiSuggestionItem,
  } from "./emojiSuggestionItems";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, Command, cn } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";
  import { Array, Either, Match } from "effect";
  import { tick } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import { mergeSuggestionItems, suggestionItemKey } from "./emojiSuggestionItems";
  import { emojiFrecency } from "./suggestion";

  interface Props {
    items: EmojiSuggestionItem[];
    command: SuggestionProps["command"];
    query: SuggestionProps["query"];
    range: SuggestionProps["range"];
    editor: SuggestionProps["editor"];
    maxResults?: number;
  }

  const { items, command, query, range, editor, maxResults = 10 }: Props = $props();

  let activeIndex = $state(0);
  let listElement = $state<HTMLElement | null>(null);
  const sortedItems = $derived.by(() => {
    const [standard, custom] = Array.partitionMap(items, (item) =>
      item.kind === "custom" ? Either.right(item) : Either.left(item.item),
    );

    return mergeSuggestionItems({
      standard: emojiFrecency.sort({ items: standard, limit: maxResults, searchQuery: query }),
      custom,
      query,
      limit: maxResults,
    });
  });
  const selectedValue = $derived(
    sortedItems[activeIndex] ? suggestionItemKey(sortedItems[activeIndex]) : "",
  );

  const selectStandard = ({ item }: StandardEmojiSuggestionItem) => {
    emojiFrecency.save({
      selectedId: item.name,
      searchQuery: query,
    });
    command({ name: item.name });
  };

  const selectCustom = ({ record }: CustomEmojiSuggestionItem) => {
    editor
      .chain()
      .focus()
      .insertContentAt(range, [
        { type: "customEmoji", attrs: { id: record.id, name: record.name } },
        { type: "text", text: " " },
      ])
      .run();
    editor.storage.customEmoji?.adapter?.onPicked?.(record, "composer");
    emojiFrecency.save({
      selectedId: `custom:${record.id}`,
      searchQuery: query,
    });
  };

  const selectItem = (item: EmojiSuggestionItem) =>
    Match.value(item).pipe(
      Match.discriminatorsExhaustive("kind")({
        standard: selectStandard,
        custom: selectCustom,
      }),
    );

  const selectByOffset = (offset: number) => {
    if (sortedItems.length === 0) return;

    activeIndex = (activeIndex + offset + sortedItems.length) % sortedItems.length;
  };

  const goDown = () => selectByOffset(1);
  const goUp = () => selectByOffset(-1);

  const selectActiveItem = () => {
    const item = sortedItems[activeIndex] ?? sortedItems[0];
    if (item) {
      selectItem(item);
    }
  };

  let hotkeyHandled = false;
  const markHandled = () => {
    hotkeyHandled = true;
  };

  const suggestionHotkeys = createMultiHotkeyHandler({
    ArrowDown: () => {
      markHandled();
      goDown();
    },
    ArrowUp: () => {
      markHandled();
      goUp();
    },
    Enter: () => {
      markHandled();
      selectActiveItem();
    },
    Tab: () => {
      markHandled();
      selectActiveItem();
    },
  });

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    hotkeyHandled = false;
    suggestionHotkeys(props.event);
    if (hotkeyHandled && (props.event.key === "ArrowDown" || props.event.key === "ArrowUp")) {
      void tick().then(() => {
        listElement
          ?.querySelector<HTMLElement>('[aria-selected="true"]')
          ?.scrollIntoView({ block: "nearest" });
      });
    }
    return hotkeyHandled;
  };
</script>

<Command.Root
  data-vaul-no-drag
  shouldFilter={false}
  disablePointerSelection
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group h-auto w-56 min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] max-h-[var(--suggestion-available-height,24rem)]")}
  value={selectedValue}
  role="listbox"
  aria-label={m.editor_emoji_suggestions_label()}
>
  <SuggestionScrollArea>
    <Command.List bind:ref={listElement} class="max-h-none overflow-visible">
      <Command.Empty class="p-2 text-xs text-muted-foreground"
        >{m.editor_emoji_no_results()}</Command.Empty
      >

      {#each sortedItems as item, index (suggestionItemKey(item))}
        <Command.Item
          value={suggestionItemKey(item)}
          class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-none transition-colors aria-selected:bg-muted/50"
          onSelect={() => selectItem(item)}
          onmousedown={(event) => event.preventDefault()}
          onpointermove={(event) => {
          if (event.pointerType === "mouse") activeIndex = index;
        }}
        >
          {#if item.kind === "custom"}
            <span class="flex size-5 shrink-0 items-center justify-center">
              <CustomEmojiImage
                src={item.record.src}
                srcset={item.record.srcset}
                sizes="28px"
                name={item.record.name}
                style="--emoji-size: 20px"
              />
            </span>
            <p class="max-w-[18ch] shrink-0 truncate font-normal leading-5 text-primary">
              :{item.record.name}:
            </p>
            {#if item.viaAlias}
              <span class="min-w-0 truncate text-[11px] text-muted-foreground"
                >{m.editor_emoji_suggestion_via_alias({ shortcode: `:${item.viaAlias}:` })}</span
              >
            {/if}
            <span
              class={[
                "ml-auto min-w-0 truncate text-[11px] text-muted-foreground",
                item.viaAlias && "hidden",
              ]}
              >{item.sourceLabel}</span
            >
          {:else}
            <span class="flex size-5 shrink-0 items-center justify-center">{item.item.emoji}</span>
            <p class="min-w-0 flex-1 truncate font-normal leading-5 text-primary">
              :{item.item.shortcodes[0]}:
            </p>
          {/if}
        </Command.Item>
      {/each}
    </Command.List>
  </SuggestionScrollArea>
</Command.Root>
