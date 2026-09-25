<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { SlashMenuItem } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { createMultiHotkeyHandler } from "@tanstack/svelte-hotkeys";
  import { tick } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";

  interface Props {
    editor: Editor;
    items: SlashMenuItem[];
    range: Range;
    menuLabel: string;
    onNoResultsSelect: () => void;
  }

  const { editor, items, range, menuLabel, onNoResultsSelect }: Props = $props();

  let activeIndex = $state<number | null>(null);
  let menuElement = $state<HTMLElement>();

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
    if (hotkeyHandled && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      void tick().then(() => {
        menuElement
          ?.querySelectorAll("button")
          [activeIndex ?? 0]?.scrollIntoView({ block: "nearest" });
      });
    }
    return hotkeyHandled;
  };
</script>

<div
  data-vaul-no-drag
  bind:this={menuElement}
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex flex-col w-56 min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] max-h-[var(--suggestion-available-height,24rem)] overflow-hidden")}
  role="menu"
  aria-label={menuLabel}
>
  <SuggestionScrollArea>
    {#if items.length === 0}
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
      {#each items as item, index (item.title)}
        <button
          type="button"
          role="menuitem"
          class={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted/50",
          activeIndex === index && "bg-muted/50",
        )}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => runCommand(index)}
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
  </SuggestionScrollArea>
</div>
