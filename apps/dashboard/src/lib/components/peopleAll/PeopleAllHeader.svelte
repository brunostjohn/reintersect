<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Search from "@lucide/svelte/icons/search";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    query: string;
    selecting: boolean;
    showSelect: boolean;
    showInvite: boolean;
    onQueryChange: (query: string) => void;
    onToggleSelecting: () => void;
    onInvite: () => void;
  }

  const {
    query,
    selecting,
    showSelect,
    showInvite,
    onQueryChange,
    onToggleSelecting,
    onInvite,
  }: Props = $props();

  const ACTION_CLASS =
    "h-8 w-8 gap-1.5 px-0 text-[13px] @[44rem]/people-head:w-auto @[44rem]/people-head:px-3 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:min-w-9";
  const ACTION_LABEL_CLASS = "sr-only @[44rem]/people-head:not-sr-only";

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

<div class="@container/people-head">
  <header class="flex flex-wrap items-center gap-x-2 gap-y-3 @[36rem]/people-head:flex-nowrap">
    <h1 class="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">
      {m.common_labels_people()}
    </h1>
    <div
      class="order-last flex h-9 w-full items-center gap-2 rounded-md border border-border/70 px-2.5 focus-within:ring-2 focus-within:ring-ring @[36rem]/people-head:order-none @[36rem]/people-head:h-8 @[36rem]/people-head:w-64 @[36rem]/people-head:shrink-0"
    >
      <Search class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        bind:this={searchInput}
        type="search"
        value={query}
        placeholder={m.people_all_search_label()}
        aria-label={m.people_all_search_label()}
        class="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13px]"
        oninput={(event) => onQueryChange(event.currentTarget.value)}
        {...testIdProps("peopleSearch")}
      >
    </div>
    {#if showSelect}
      <Button
        variant="outline"
        size="sm"
        class={cn(ACTION_CLASS, "aria-pressed:bg-muted")}
        aria-pressed={selecting}
        onclick={onToggleSelecting}
        {...testIdProps("peopleSelectToggle")}
      >
        {#if selecting}
          <Check class="size-4" aria-hidden="true" />
        {:else}
          <ListChecks class="size-4" aria-hidden="true" />
        {/if}
        <span class={ACTION_LABEL_CLASS}>
          {selecting ? m.common_actions_done() : m.people_all_select()}
        </span>
      </Button>
    {/if}
    {#if showInvite}
      <Button
        size="sm"
        class={cn(ACTION_CLASS, "bg-brand-600 text-white hover:bg-brand-700")}
        onclick={onInvite}
      >
        <UserPlus class="size-4" aria-hidden="true" />
        <span class={ACTION_LABEL_CLASS}>{m.people_all_invite()}</span>
      </Button>
    {/if}
  </header>
</div>
