<script module lang="ts">
  export const COMBOBOX_ITEM_CLASS =
    "gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10";

  export const COMBOBOX_STATUS_CLASS =
    "m-0 flex items-center gap-2 border-t border-card-foreground/10 px-3 py-2 text-xs text-muted-foreground";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Command, cn, Popover } from "@reintersect/ui";
  import { COMPACT_MENU_CONTENT_CLASS } from "@reintersect/ui/menuAppearance";

  interface Props {
    id: string;
    labelId: string;
    searchPlaceholder: string;
    open?: boolean;
    query?: string;
    disabled?: boolean;
    busy?: boolean;
    value: Snippet;
    children?: Snippet;
    status?: Snippet;
  }

  let {
    id,
    labelId,
    searchPlaceholder,
    open = $bindable(false),
    query = $bindable(""),
    disabled = false,
    busy = false,
    value,
    children,
    status,
  }: Props = $props();

  const handleOpenChange = (next: boolean) => {
    if (!next) query = "";
  };
</script>

<Popover.Root bind:open onOpenChange={handleOpenChange}>
  <Popover.Trigger
    {id}
    {disabled}
    aria-labelledby={`${labelId} ${id}`}
    class="flex h-10 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
  >
    <span class="flex min-w-0 flex-1 items-center gap-2">{@render value()}</span>
    {#if busy}
      <LoaderCircle
        class="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
        aria-hidden="true"
      />
    {:else}
      <ChevronsUpDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
  </Popover.Trigger>
  <Popover.Content
    align="start"
    class={cn(
      COMPACT_MENU_CONTENT_CLASS,
      "w-[var(--bits-popover-anchor-width)] max-w-[calc(100vw-2rem)] p-0",
    )}
  >
    <Command.Root
      label={searchPlaceholder}
      shouldFilter={false}
      class="bg-transparent text-primary"
    >
      <Command.Input bind:value={query} placeholder={searchPlaceholder} class="h-10 md:text-sm" />
      <Command.List class="max-h-72 p-1"> {@render children?.()} </Command.List>
      {@render status?.()}
    </Command.Root>
  </Popover.Content>
</Popover.Root>
