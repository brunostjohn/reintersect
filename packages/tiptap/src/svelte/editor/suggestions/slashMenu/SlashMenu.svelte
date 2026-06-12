<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { Component } from "svelte";
  import { cn } from "@reintersect/ui";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";

  interface SlashMenuItem {
    title: string;
    description: string;
    icon: Component;
    command: (props: { editor: Editor; range: Range }) => void;
  }

  interface Props {
    editor: Editor;
    items: SlashMenuItem[];
    range: Range;
    onNoResultsSelect: () => void;
  }

  const { editor, items, range, onNoResultsSelect }: Props = $props();

  let activeIndex = $state<number | null>(null);

  $effect(() => {
    if (items.length === 0) {
      activeIndex = 0;
    } else if (activeIndex === null || activeIndex >= items.length) {
      activeIndex = 0;
    }
  });

  const runCommand = (index: number) => {
    const item = items[index];
    if (!item) return;

    item.command({ editor, range });
  };

  const createCommand = (index: number) => (event: PointerEvent) => {
    event.preventDefault();
    runCommand(index);
  };

  const selectNoResults = (event: PointerEvent) => {
    event.preventDefault();
    onNoResultsSelect();
  };

  const selectNext = () => {
    if (items.length === 0) {
      activeIndex = 0;
    } else {
      activeIndex = ((activeIndex ?? -1) + 1) % items.length;
    }
  };

  const selectPrevious = () => {
    if (items.length === 0) {
      activeIndex = 0;
    } else {
      activeIndex = ((activeIndex ?? 0) - 1 + items.length) % items.length;
    }
  };

  const selectActive = () => {
    if (items.length === 0) {
      onNoResultsSelect();
    } else {
      runCommand(activeIndex ?? 0);
    }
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
    hotkeyHandled = false;
    suggestionHotkeys(event);
    return hotkeyHandled;
  };
</script>

<div
  class="group w-56 overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  role="menu"
  aria-label="Block commands"
>
  {#if items.length === 0}
    <button
      type="button"
      role="menuitem"
      class={cn(
        "flex w-full items-center rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground outline-none transition-colors hover:bg-muted/50",
        activeIndex === 0 && "bg-muted/50 text-primary",
      )}
      onpointerdown={selectNoResults}
      onmouseenter={() => (activeIndex = 0)}
    >
      No results found
    </button>
  {:else}
    {#each items as item, index (item.title)}
      <button
        type="button"
        role="menuitem"
        class={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted/50",
          activeIndex === index && "bg-muted/50",
        )}
        onpointerdown={createCommand(index)}
        onmouseenter={() => (activeIndex = index)}
      >
        <div class="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
          <item.icon class="size-3.5" />
        </div>
        <div class="min-w-0 flex-1 text-left">
          <p class="truncate text-xs font-normal leading-5 text-primary">{item.title}</p>
        </div>
      </button>
    {/each}
  {/if}
</div>
