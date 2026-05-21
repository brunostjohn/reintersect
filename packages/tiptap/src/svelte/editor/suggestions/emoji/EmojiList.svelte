<script lang="ts">
  import type { EmojiItem } from "@tiptap/extension-emoji";
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import { Command } from "@reintersect/ui";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";
  import { emojiFrecency } from "./suggestion";

  interface Props {
    items: EmojiItem[];
    command: SuggestionProps["command"];
    query: SuggestionProps["query"];
    maxResults?: number;
  }

  const { items, command, query, maxResults = 10 }: Props = $props();

  let activeIndex = $state(0);
  const sortedItems = $derived(
    emojiFrecency.sort({ items, limit: maxResults, searchQuery: query }),
  );
  const selectedValue = $derived(sortedItems[activeIndex]?.shortcodes[0] ?? "");

  const selectItem = (item: EmojiItem) => {
    emojiFrecency.save({
      selectedId: item.name,
      searchQuery: query,
    });
    command({ name: item.name });
  };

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
    return hotkeyHandled;
  };
</script>

<Command.Root
  shouldFilter={false}
  class="group w-56 overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  value={selectedValue}
>
  <Command.List class="h-fit max-h-none max-w-96 overflow-visible">
    <Command.Empty class="p-2 text-xs text-muted-foreground">No emoji found.</Command.Empty>

    {#each sortedItems as item (item.shortcodes[0])}
      <Command.Item
        value={item.shortcodes[0]}
        class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-none transition-colors aria-selected:bg-muted/50"
        onSelect={() => selectItem(item)}
      >
        <span class="flex size-5 shrink-0 items-center justify-center">{item.emoji}</span>
        <p class="min-w-0 flex-1 truncate font-normal leading-5 text-primary">
          :{item.shortcodes[0]}:
        </p>
      </Command.Item>
    {/each}
  </Command.List>
</Command.Root>
