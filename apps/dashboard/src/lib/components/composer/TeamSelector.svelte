<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import { Button, Command, type CommandRef, Dialog, Popover } from "@reintersect/ui";
  import { watch } from "runed";
  import { onMount, tick } from "svelte";

  type ComposerCircleItem = QueryResultType<typeof queries.circles.myCircles>[number];

  interface Props {
    circles: ComposerCircleItem[];
    selectedCircleId: string | null;
    compact?: boolean;
    onSelect: (circleId: string) => void;
  }

  const { circles, selectedCircleId, compact = false, onSelect }: Props = $props();

  let open = $state(false);
  let triggerRef: HTMLButtonElement | null = $state(null);
  let commandRef: CommandRef | null = $state(null);
  let measureRef: HTMLButtonElement | null = $state(null);
  let triggerWidth = $state(9);

  const selectedCircle = $derived(circles.find(({ team }) => team?.id === selectedCircleId)?.team);

  const updateTriggerWidth = async () => {
    await tick();
    const width = measureRef?.scrollWidth;
    if (!width) return;

    triggerWidth = Math.min(width / 16 + (compact ? 0 : 0.25), 28);
  };

  onMount(() => {
    void updateTriggerWidth();
  });

  watch([() => selectedCircle?.name, () => selectedCircle?.emoji, () => compact], () => {
    void updateTriggerWidth();
  });

  const focusCurrentOrFirst = async () => {
    await tick();
    const allItems = commandRef?.getValidItems() ?? [];
    const selectedItem = allItems.find((item) => "selected" in item.dataset);

    (selectedItem ?? allItems[0])?.focus();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    open = nextOpen;
    if (!nextOpen) return;

    if (compact) return;

    void focusCurrentOrFirst();
  };

  const selectCircle = (circleId: string) => {
    onSelect(circleId);
    open = false;
  };

  export const focus = () => {
    triggerRef?.focus();
  };
</script>

<button
  type="button"
  tabindex="-1"
  class={compact
    ? "pointer-events-none invisible absolute left-0 top-0 flex h-auto w-fit max-w-none items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm"
    : "pointer-events-none invisible absolute left-0 top-0 flex h-auto w-fit max-w-none items-center gap-2 whitespace-nowrap rounded-xl px-4 py-1.5 text-sm"}
  bind:this={measureRef}
  aria-hidden="true"
>
  {#if selectedCircle}
    <span>{selectedCircle.emoji ?? "#"}</span>
    <span class="font-normal">{selectedCircle.name}</span>
  {:else}
    <span class="text-muted-foreground">Select circle</span>
  {/if}
</button>

{#if compact}
  <Dialog.Root {open} onOpenChange={handleOpenChange}>
    <Dialog.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dialog.Trigger>

    <Dialog.Content
      hideClose
      class="w-[min(calc(100vw-3rem),16rem)] overflow-hidden rounded-2xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 data-[state=closed]:!zoom-out-100 data-[state=open]:!zoom-in-100 dark:backdrop-brightness-75"
      style="top: calc(50% + 3rem);"
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {@render mobileContent()}
    </Dialog.Content>
  </Dialog.Root>
{:else}
  <Popover.Root {open} onOpenChange={handleOpenChange}>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>

    <Popover.Content
      align="start"
      class="w-[min(calc(100vw-2rem),13rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {@render content()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Button
    {...props}
    type="button"
    variant="outline"
    class={compact
      ? "team-selector-trigger h-auto max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-3 py-2 text-primary hover:bg-muted"
      : "team-selector-trigger h-auto max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-4 py-1.5 text-primary hover:bg-muted"}
    style={`width: ${triggerWidth}rem;`}
    bind:ref={triggerRef}
    aria-label="Select conversation circle"
  >
    {#if selectedCircle}
      <span>{selectedCircle.emoji ?? "#"}</span>
      <span class="min-w-0 truncate font-normal">{selectedCircle.name}</span>
    {:else}
      <span class="min-w-0 truncate text-muted-foreground">Select circle</span>
    {/if}
  </Button>
{/snippet}

{#snippet mobileContent()}
  <div class="relative px-4 pb-1 pt-4">
    <Dialog.Title class="text-base font-semibold text-primary">Circle</Dialog.Title>
    <Dialog.Close
      class="absolute right-2 top-2 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label="Close circle picker"
    >
      <X class="size-4" />
    </Dialog.Close>
  </div>

  <div class="max-h-44 overflow-y-auto px-3 pb-3">
    {#each circles as { team }, index (team?.id ?? index)}
      {#if team}
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-xl px-1 py-2 text-left text-base outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
          onclick={() => selectCircle(team.id)}
        >
          <span>{team.emoji ?? "#"}</span>
          <span class="min-w-0 flex-1 truncate font-medium">{team.name}</span>
          {#if team.id === selectedCircleId}
            <Check class="ml-auto size-4 text-primary" />
          {/if}
        </button>
      {/if}
    {/each}

    {#if circles.length === 0}
      <p class="px-1 py-2 text-sm text-muted-foreground">No circles found.</p>
    {/if}
  </div>
{/snippet}

{#snippet content()}
  <Command.Root loop bind:commandRef class="w-full bg-transparent text-primary">
    <Command.List class="max-h-72 p-0">
      <Command.Empty class="p-4 text-sm text-muted-foreground">No circles found.</Command.Empty>
      {#each circles as { team }, index (team?.id ?? index)}
        {#if team}
          <Command.Item
            value={`${team.name} ${team.slug}`}
            class="gap-2 rounded-lg px-2.5 py-1.5"
            onSelect={() => selectCircle(team.id)}
          >
            <span>{team.emoji ?? "#"}</span>
            <span class="min-w-0 max-w-60 truncate font-medium">{team.name}</span>
            {#if team.id === selectedCircleId}
              <Check class="ml-auto size-4 text-muted-foreground" />
            {/if}
          </Command.Item>
        {/if}
      {/each}
    </Command.List>
  </Command.Root>
{/snippet}

<style>
  :global(.team-selector-trigger) {
    transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
    will-change: width;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.team-selector-trigger) {
      transition: none;
    }
  }
</style>
