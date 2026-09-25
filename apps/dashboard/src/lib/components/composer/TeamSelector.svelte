<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, Command, type CommandRef, Dialog, Popover } from "@reintersect/ui";
  import { tick } from "svelte";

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

  const selectedCircle = $derived(circles.find(({ team }) => team?.id === selectedCircleId)?.team);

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

{#if compact}
  <Dialog.Root {open} onOpenChange={handleOpenChange}>
    <Dialog.Trigger>
      {#snippet child({ props: triggerProps })}
        {@render trigger(triggerProps)}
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
      {#snippet child({ props: triggerProps })}
        {@render trigger(triggerProps)}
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
      ? "h-auto w-fit max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-3 py-2 text-primary hover:bg-muted"
      : "h-auto w-fit max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-4 py-1.5 text-primary hover:bg-muted"}
    bind:ref={triggerRef}
    aria-label={m.composer_circle_select_label()}
  >
    {#if selectedCircle}
      <span>{selectedCircle.emoji ?? "#"}</span>
      <span class="min-w-0 truncate font-normal">{selectedCircle.name}</span>
    {:else}
      <span class="min-w-0 truncate text-muted-foreground"
        >{m.composer_circle_select_placeholder()}</span
      >
    {/if}
  </Button>
{/snippet}

{#snippet mobileContent()}
  <div class="relative px-4 pb-1 pt-4">
    <Dialog.Title class="text-base font-semibold text-primary"
      >{m.common_labels_circle()}</Dialog.Title
    >
    <Dialog.Close
      class="absolute right-2 top-2 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.composer_circle_picker_close()}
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
      <p class="px-1 py-2 text-sm text-muted-foreground">{m.composer_circle_picker_empty()}</p>
    {/if}
  </div>
{/snippet}

{#snippet content()}
  <Command.Root loop bind:commandRef class="w-full bg-transparent text-primary">
    <Command.List class="max-h-72 p-0">
      <Command.Empty class="p-4 text-sm text-muted-foreground"
        >{m.composer_circle_picker_empty()}</Command.Empty
      >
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
