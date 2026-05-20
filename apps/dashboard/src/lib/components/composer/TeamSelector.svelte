<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import Check from "@lucide/svelte/icons/check";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import Search from "@lucide/svelte/icons/search";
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
  let search = $state("");
  let triggerRef: HTMLButtonElement | null = $state(null);
  let inputRef: HTMLInputElement | null = $state(null);
  let commandRef: CommandRef | null = $state(null);

  const selectedCircle = $derived(circles.find(({ team }) => team?.id === selectedCircleId)?.team);

  const handleOpenChange = (nextOpen: boolean) => {
    open = nextOpen;
    if (!nextOpen) return;

    search = "";
    if (!compact) {
      void tick().then(() => inputRef?.focus());
    }
  };

  const selectCircle = (circleId: string) => {
    onSelect(circleId);
    inputRef?.blur();
    open = false;
  };

  const selectCurrentOrFirst = () => {
    const allItems = commandRef?.getValidItems() ?? [];
    const selectedItem = allItems.find(
      (item) => "commandItem" in item.dataset && "selected" in item.dataset,
    );

    (selectedItem ?? allItems[0])?.click();
  };

  const handleInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      commandRef?.updateSelectedByItem(1);
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      commandRef?.updateSelectedByItem(-1);
      return;
    }

    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      selectCurrentOrFirst();
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      open = false;
      triggerRef?.focus();
    }
  };

  export const focus = () => {
    triggerRef?.focus();
  };
</script>

{#if compact}
  <Dialog.Root {open} onOpenChange={handleOpenChange}>
    <Dialog.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dialog.Trigger>

    <Dialog.Content
      hideClose
      class="w-[min(calc(100vw-2rem),20rem)] overflow-hidden rounded-xl p-0 data-[state=closed]:!zoom-out-100 data-[state=open]:!zoom-in-100"
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {@render content()}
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
      class="w-[min(calc(100vw-2rem),20rem)] p-0"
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
      ? "h-auto w-fit min-w-28 max-w-full justify-start rounded-full px-3 py-2"
      : "h-auto w-fit max-w-72 justify-start rounded-full px-4 py-1.5"}
    bind:ref={triggerRef}
    aria-label="Select conversation circle"
  >
    {#if selectedCircle}
      <span>{selectedCircle.emoji ?? "#"}</span>
      <span class="min-w-0 truncate font-normal">{selectedCircle.name}</span>
    {:else}
      <span class="min-w-0 truncate text-muted-foreground">Select circle</span>
    {/if}
    {#if !compact}
      <ChevronsUpDown class="ml-auto size-4 shrink-0 text-muted-foreground" />
    {/if}
  </Button>
{/snippet}

{#snippet content()}
  <Command.Root loop bind:commandRef class="w-full">
    <div class="flex items-center gap-2 border-b px-3">
      <Search class="size-4 text-muted-foreground" />
      <Command.Input
        bind:value={search}
        bind:ref={inputRef}
        renderNothing
        class="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        placeholder="Search circles..."
        onkeydown={handleInputKeyDown}
      />
    </div>

    <Command.List class="max-h-72 p-2">
      <Command.Empty class="p-4 text-sm text-muted-foreground">No circles found.</Command.Empty>
      {#each circles as { team }, index (team?.id ?? index)}
        {#if team}
          <Command.Item
            value={`${team.name} ${team.slug}`}
            class="gap-3 rounded-lg px-3 py-2"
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
