<script lang="ts">
  import type { SetupItem, SetupItemId } from "./items";
  import type { SetupPartDefinition } from "./parts";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { cn } from "@reintersect/ui/utils";
  import { backOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { scale, slide } from "svelte/transition";
  import HomeSetupItem from "./HomeSetupItem.svelte";

  interface Props {
    definition: SetupPartDefinition;
    items: readonly SetupItem[];
    expanded: boolean;
    onToggle: () => void;
    onSelect: (item: SetupItem, event: MouseEvent) => void;
    onSkip: (id: SetupItemId) => void;
  }

  const { definition, items, expanded, onToggle, onSelect, onSkip }: Props = $props();

  const POP_MS = 320;
  const SLIDE_MS = 200;

  const open = $derived(items.filter((item) => !item.done));
  const lit = $derived(open.length === 0);
  const count = $derived(`${items.length - open.length}/${items.length}`);
  const notes = $derived(items.flatMap(({ note }) => (note === undefined ? [] : [note])));
</script>

{#snippet disc()}
  <span
    class={cn(
      "flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none",
      lit ? definition.solid : cn(definition.soft, definition.ink),
    )}
    aria-hidden="true"
  >
    {#if lit}
      <span
        class="flex"
        in:scale={{
          start: 0.4,
          duration: prefersReducedMotion.current ? 0 : POP_MS,
          easing: backOut,
        }}
      >
        <Check class="size-3.5" strokeWidth={2.75} />
      </span>
    {:else}
      <definition.Icon class="size-3.5" />
    {/if}
  </span>
{/snippet}

<div class="hidden items-center gap-3 sm:flex">
  <div class="flex w-28 shrink-0 items-center gap-2">
    {@render disc()}
    <h3 class="truncate text-sm font-medium leading-none">{definition.name}</h3>
  </div>
  {#if lit}
    <p class="min-w-0 truncate text-[13px] text-muted-foreground">{notes[0] ?? definition.on}</p>
  {:else}
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <ul class="flex min-w-0 flex-1 flex-wrap gap-2">
        {#each open as item (item.id)}
          <HomeSetupItem {item} variant="chip" {onSelect} {onSkip} />
        {/each}
      </ul>
      {#each notes as note (note)}
        <p class="text-[13px] text-muted-foreground">{note}</p>
      {/each}
    </div>
  {/if}
</div>

<div class="sm:hidden">
  {#if lit}
    <div class="flex h-9 items-center gap-2.5">
      {@render disc()}
      <h3 class="text-sm font-medium leading-none">{definition.name}</h3>
      <span class="ml-auto text-[13px] text-muted-foreground">{notes[0] ?? definition.on}</span>
    </div>
  {:else}
    <button
      type="button"
      class="flex h-9 w-full items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      aria-expanded={expanded}
      onclick={onToggle}
    >
      {@render disc()}
      <h3 class="text-sm font-medium leading-none">{definition.name}</h3>
      <span class="ml-auto text-xs tabular-nums text-muted-foreground">{count}</span>
      <span class="flex size-6 shrink-0 items-center justify-center">
        <ChevronDown
          class={cn(
            "size-4 text-muted-foreground/60 transition-transform duration-200 motion-reduce:transition-none",
            expanded && "rotate-180",
          )}
          aria-hidden="true"
        />
      </span>
    </button>
    {#if expanded}
      <ul
        class="flex flex-col pb-1"
        transition:slide={{ duration: prefersReducedMotion.current ? 0 : SLIDE_MS }}
      >
        {#each open as item (item.id)}
          <HomeSetupItem {item} variant="row" {onSelect} {onSkip} />
        {/each}
      </ul>
      {#each notes as note (note)}
        <p class="px-2 pb-1 text-[13px] text-muted-foreground">{note}</p>
      {/each}
    {/if}
  {/if}
</div>
