<script module lang="ts">
  const SUBMENU_TRIGGER_SELECTOR = '[role="menuitem"][aria-haspopup="menu"]';
</script>

<script lang="ts">
  import type { DraftCircle } from "./types";
  import type { PickerRequest } from "./workbenchState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Command, cn } from "@reintersect/ui";
  import { Array } from "effect";
  import { circleDisplayName } from "./circleDraftGroup";
  import { matchingTargets, pickerTargets, suggestedTargets } from "./pickerModel";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    request: PickerRequest;
    label: string;
    listClass: string;
    inMenu?: boolean;
    autofocus?: boolean;
    onPick: (key: string) => void;
  }

  const { request, label, listClass, inMenu = false, autofocus = false, onPick }: Props = $props();

  const { draft } = useWorkbench();

  let query = $state("");
  let input = $state<HTMLInputElement | null>(null);

  const searching = $derived(query.trim().length > 0);
  const targets = $derived(pickerTargets(draft, request));
  const suggested = $derived(searching ? [] : suggestedTargets(draft, request, targets));
  const others = $derived(
    searching
      ? matchingTargets(targets, query)
      : Array.filter(targets, (circle) => !suggested.includes(circle)),
  );

  $effect(() => {
    if (autofocus) input?.focus({ preventScroll: true });
  });

  const keepKeysFromMenu = (event: KeyboardEvent) => {
    const leavesSubmenu = event.key === "ArrowLeft" && query.length === 0;

    if (event.key === "Escape" || event.key === "Tab" || leavesSubmenu) return;

    event.stopPropagation();
  };

  const reclaimFocus = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (autofocus && !event.currentTarget.contains(document.activeElement)) {
      input?.focus({ preventScroll: true });
    }
  };

  const focusAfterTriggerClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest(SUBMENU_TRIGGER_SELECTOR) === null) return;

    input?.focus({ preventScroll: true });
  };
</script>

<svelte:document onclick={inMenu && autofocus ? focusAfterTriggerClick : undefined} />

{#snippet option(circle: DraftCircle)}
  <Command.Item
    value={circle.key}
    onSelect={() => onPick(circle.key)}
    class="gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10"
  >
    <span class="w-5 shrink-0 text-center text-base leading-none" aria-hidden="true">
      {circle.emoji}
    </span>
    <span class="min-w-0 flex-1 truncate">{circleDisplayName(circle)}</span>
    <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
      {m.slack_import_count_channels({ count: circle.channels.length })}
    </span>
  </Command.Item>
{/snippet}

<Command.Root
  {label}
  shouldFilter={false}
  class="bg-transparent text-primary"
  onkeydown={inMenu ? keepKeysFromMenu : undefined}
  onpointerenter={inMenu ? reclaimFocus : undefined}
>
  <Command.Input
    bind:ref={input}
    bind:value={query}
    placeholder={m.slack_import_picker_placeholder()}
    class="h-10 md:text-[13px]"
  />
  <Command.List class={cn("p-1", listClass)}>
    {#if suggested.length > 0}
      <Command.Group heading={m.slack_import_picker_suggested()} class="p-0">
        {#each suggested as circle (circle.key)}
          {@render option(circle)}
        {/each}
      </Command.Group>
      {#if others.length > 0}
        <Command.Group heading={m.slack_import_picker_circles()} class="p-0">
          {#each others as circle (circle.key)}
            {@render option(circle)}
          {/each}
        </Command.Group>
      {/if}
    {:else}
      {#each others as circle (circle.key)}
        {@render option(circle)}
      {/each}
    {/if}
  </Command.List>
  {#if suggested.length + others.length === 0}
    <p class="px-3 pb-4 pt-2 text-center text-[13px] text-muted-foreground">
      {m.slack_import_picker_empty()}
    </p>
  {/if}
</Command.Root>
