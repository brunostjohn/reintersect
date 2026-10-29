<script lang="ts">
  import type { PickerCell } from "#lib/components/emojiPicker/types.js";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import CustomEmojiImage from "#lib/components/emojiPicker/CustomEmojiImage.svelte";
  import {
    COMPACT_COLUMN_COUNT,
    cellKey,
    type PickerRow,
    type PickerSectionId,
  } from "#lib/components/emojiPicker/emojiPickerRows.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { WorkspaceAvatar } from "#lib/components/workspaceAvatar/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    columnCount: number;
    fullWidth?: boolean;
    onSelect: (cell: PickerCell, sectionId: PickerSectionId) => void;
    row: PickerRow;
  }

  const { columnCount, fullWidth = false, onSelect, row }: Props = $props();

  const cellButtonClass = $derived(
    cn(
      "group flex aspect-square items-center justify-center rounded-full text-xl leading-none",
      fullWidth ? "size-11" : "size-9",
    ),
  );
  const cellFaceSizeClass = $derived(fullWidth ? "size-9" : "size-8");
</script>

<div class="w-full">
  {#if row.type === "header"}
    <div
      id={row.sectionId}
      class="flex items-center gap-1.5 px-[1rem] py-1 text-sm font-medium text-muted-foreground"
    >
      {#if row.icon?.kind === "emoji"}
        <span class="flex size-4 items-center justify-center leading-none" aria-hidden="true">
          {row.icon.glyph}
        </span>
      {:else if row.icon?.kind === "avatar"}
        <WorkspaceAvatar
          id={row.icon.id}
          name={row.icon.name}
          src={row.icon.src}
          srcset={row.icon.srcset}
        />
      {/if}
      {row.label}
    </div>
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
      {#each row.cells as cell (cellKey(cell))}
        {#if cell.kind === "standard"}
          <button
            type="button"
            aria-label={cell.emoji.skins[0].native}
            class={cellButtonClass}
            onclick={() => onSelect(cell, row.sectionId)}
          >
            <span
              class={cn(
                "flex items-center justify-center rounded-full transition-colors group-hover:bg-muted",
                cellFaceSizeClass,
              )}
            >
              {cell.emoji.skins[0].native}
            </span>
          </button>
        {:else if cell.kind === "custom"}
          <button
            type="button"
            aria-label={`:${cell.item.name}:`}
            title={`:${cell.item.name}:`}
            class={cellButtonClass}
            onclick={() => onSelect(cell, row.sectionId)}
          >
            <span
              class={cn(
                "flex items-center justify-center rounded-full transition-colors group-hover:bg-muted",
                cellFaceSizeClass,
              )}
            >
              <CustomEmojiImage
                src={cell.item.src}
                srcset={cell.item.srcset}
                sizes="28px"
                name={cell.item.name}
                style="--emoji-size: 28px"
              />
            </span>
          </button>
        {:else}
          <Tooltip.Root delayDuration={700}>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <button
                  {...props}
                  type="button"
                  aria-label={m.common_actions_add_emoji()}
                  class={cellButtonClass}
                  onclick={() => onSelect(cell, row.sectionId)}
                >
                  <span
                    class={cn(
                      "flex items-center justify-center rounded-full border border-dashed border-border/80 text-muted-foreground transition-colors group-hover:bg-muted group-hover:text-foreground",
                      cellFaceSizeClass,
                    )}
                  >
                    <Plus class="size-4" aria-hidden="true" />
                  </span>
                </button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content class="[@media(pointer:coarse)]:hidden"
                >{m.common_actions_add_emoji()}</Tooltip.Content
              >
            </Tooltip.Portal>
          </Tooltip.Root>
        {/if}
      {/each}
    </div>
  {/if}
</div>
