<script lang="ts">
  import type { ActionSearchResult, SearchResult } from "$lib/search/types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { BlobatarAvatar, Command } from "@reintersect/ui";
  import { formatForDisplay } from "@tanstack/svelte-hotkeys";
  import PaletteRow from "./PaletteRow.svelte";

  interface Props {
    result: ActionSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect} framed={result.avatarId === undefined}>
  {#snippet leading()}
    {#if result.avatarId !== undefined}
      <BlobatarAvatar id={result.avatarId} animate="hover" class="size-8 [&_svg]:!size-full" />
    {:else if result.emoji}
      <span aria-hidden="true" class="text-base leading-none">{result.emoji}</span>
    {:else}
      <result.icon aria-hidden="true" />
    {/if}
  {/snippet}

  {#snippet title()}
    <span class="flex min-w-0 items-center gap-1">
      {#each result.path as segment, index (index)}
        {#if index > 0}
          <ChevronRight aria-hidden="true" class="!size-3.5 shrink-0 text-muted-foreground" />
        {/if}
        <span
          class={index < result.path.length - 1
            ? "shrink-0 font-normal text-muted-foreground"
            : "truncate"}
          >{segment}</span
        >
      {/each}
    </span>
  {/snippet}

  {#snippet trailing()}
    {#if result.shortcut}
      <Command.Shortcut class="shrink-0 tracking-normal">
        {formatForDisplay(result.shortcut)}
      </Command.Shortcut>
    {/if}
  {/snippet}
</PaletteRow>
