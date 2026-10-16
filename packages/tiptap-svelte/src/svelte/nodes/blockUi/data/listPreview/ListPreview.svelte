<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { Snippet } from "svelte";
  import { Render } from "@humanspeak/svelte-render";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import {
    isListPreviewed,
    LIST_PREVIEW_SIZE,
    listPreviewOf,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { flushSync } from "svelte";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    items: ReadonlyArray<ComponentRenderConfig>;
    list: Snippet<[{ id: string; rows: Snippet }]>;
  }

  const { items, list }: Props = $props();

  const id = $props.id();

  let expanded = $state(false);
  const previewed = $derived(isListPreviewed(items.length));
  const shown = $derived(listPreviewOf({ items, expanded }));

  const focusFirstRevealed = () => {
    const row = document.getElementById(id)?.children.item(LIST_PREVIEW_SIZE);

    if (!(row instanceof HTMLElement)) return;

    row.tabIndex = -1;
    row.focus();
  };

  const toggle = () => {
    expanded = !expanded;

    if (!expanded) return;

    flushSync();
    focusFirstRevealed();
  };
</script>

{#snippet rows()}
  {#each shown as item, index (index)}
    <Render of={item} />
  {/each}
{/snippet}

{#if previewed}
  <div class="flex min-w-0 flex-col items-start gap-2" data-list-preview>
    <div class="w-full min-w-0">{@render list({ id, rows })}</div>
    <button
      type="button"
      class={cn(
        "-ms-2 inline-flex h-7 max-w-full items-center gap-1 rounded-md px-2 text-[13px] font-medium leading-[18px] text-foreground/80 transition-colors hover:bg-foreground/[0.06] hover:text-foreground [@media(pointer:coarse)]:h-9",
        BLOCK_UI_FOCUS_RING_CLASS,
      )}
      aria-expanded={expanded}
      aria-controls={id}
      onclick={toggle}
    >
      <span class="min-w-0 tabular-nums">
        {expanded
          ? m.common_actions_show_fewer()
          : m.integration_blocks_data_list_show_all({ count: items.length })}
      </span>
      <ChevronDown
        class={cn(
          "size-3.5 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none",
          expanded && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
  </div>
{:else}
  {@render list({ id, rows })}
{/if}
