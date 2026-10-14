<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Plus from "@lucide/svelte/icons/plus";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import CirclesFilterMenu from "./CirclesFilterMenu.svelte";

  interface Props {
    external: boolean;
    counts: { all: number; external: number };
    query: string;
    selecting: boolean;
    showSelect: boolean;
    showCreate: boolean;
    onQueryChange: (query: string) => void;
    onToggleSelecting: () => void;
    onCreate: () => void;
  }

  const {
    external,
    counts,
    query,
    selecting,
    showSelect,
    showCreate,
    onQueryChange,
    onToggleSelecting,
    onCreate,
  }: Props = $props();

  const ACTION_CLASS =
    "h-8 w-8 gap-1.5 px-0 text-[13px] @[44rem]/circles-head:w-auto @[44rem]/circles-head:px-3 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:min-w-9";
  const ACTION_LABEL_CLASS = "sr-only @[44rem]/circles-head:not-sr-only";

  let searchInput = $state<HTMLInputElement | null>(null);

  const focusSearch = (event: KeyboardEvent) => {
    const { target } = event;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

    if (event.key !== "/" || typing || event.metaKey || event.ctrlKey) return;

    event.preventDefault();
    searchInput?.focus();
  };
</script>

<svelte:window onkeydown={focusSearch} />

<div class="@container/circles-head">
  <header class="flex flex-wrap items-center gap-x-2 gap-y-3 @[36rem]/circles-head:flex-nowrap">
    <h1 class="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">
      {m.common_labels_circles()}
    </h1>
    <CirclesFilterMenu {external} {counts} />
    <div
      class="order-last flex h-9 w-full items-center gap-2 rounded-md border border-border/70 px-2.5 focus-within:ring-2 focus-within:ring-ring @[36rem]/circles-head:order-none @[36rem]/circles-head:h-8 @[36rem]/circles-head:w-64 @[36rem]/circles-head:shrink-0"
    >
      <Search class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        bind:this={searchInput}
        type="search"
        value={query}
        placeholder={m.circles_all_search_label()}
        aria-label={m.circles_all_search_label()}
        class="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13px]"
        oninput={(event) => onQueryChange(event.currentTarget.value)}
        {...testIdProps("circlesSearch")}
      >
    </div>
    {#if showSelect}
      <Button
        variant="outline"
        size="sm"
        class={cn(ACTION_CLASS, "aria-pressed:bg-muted")}
        aria-pressed={selecting}
        onclick={onToggleSelecting}
        {...testIdProps("circlesSelectToggle")}
      >
        {#if selecting}
          <Check class="size-4" aria-hidden="true" />
        {:else}
          <ListChecks class="size-4" aria-hidden="true" />
        {/if}
        <span class={ACTION_LABEL_CLASS}>
          {selecting ? m.common_actions_done() : m.circles_all_select()}
        </span>
      </Button>
    {/if}
    {#if showCreate}
      <Button
        size="sm"
        class={cn(ACTION_CLASS, "bg-brand-600 text-white hover:bg-brand-700")}
        onclick={onCreate}
      >
        <Plus class="size-4" aria-hidden="true" />
        <span class={ACTION_LABEL_CLASS}>{m.circles_all_create()}</span>
      </Button>
    {/if}
  </header>
</div>
