<script lang="ts">
  import type { Emoji } from "#lib/components/emojiPicker/types.js";
  import {
    COMPACT_COLUMN_COUNT,
    type EmojiRow,
    type PickerRow,
  } from "#lib/components/emojiPicker/emojiPickerRows.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    columnCount: number;
    fullWidth?: boolean;
    onSelect: (emoji: Emoji, sectionId: EmojiRow["sectionId"]) => void;
    row: PickerRow;
  }

  const { columnCount, fullWidth = false, onSelect, row }: Props = $props();
</script>

<div class="w-full">
  {#if row.type === "header"}
    <p id={row.sectionId} class="px-[1rem] py-1 text-sm font-medium text-muted-foreground">
      {row.label}
    </p>
  {:else if row.type === "empty"}
    <p class="px-[1rem] py-3 text-sm font-medium text-muted-foreground">{row.label}</p>
  {:else}
    <div
      class={cn(
        "grid px-2",
        fullWidth ? "w-full" : "max-w-fit",
        columnCount === COMPACT_COLUMN_COUNT ? "grid-cols-8" : "grid-cols-9",
      )}
    >
      {#each row.emojis as emoji (emoji.id)}
        <button
          type="button"
          aria-label={emoji.skins[0].native}
          class={cn(
            "group flex aspect-square items-center justify-center rounded-full text-xl leading-none",
            fullWidth ? "size-11" : "size-9",
          )}
          onclick={() => onSelect(emoji, row.sectionId)}
        >
          <span
            class={cn(
              "flex items-center justify-center rounded-full transition-colors group-hover:bg-muted",
              fullWidth ? "size-9" : "size-8",
            )}
          >
            {emoji.skins[0].native}
          </span>
        </button>
      {/each}
    </div>
  {/if}
</div>
