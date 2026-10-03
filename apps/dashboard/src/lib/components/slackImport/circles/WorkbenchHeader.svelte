<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Dropdown } from "@reintersect/ui";
  import SummarySentence from "./SummarySentence.svelte";
  import { useWorkbench } from "./workbench.svelte";

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  const EDITABLE_TARGETS =
    "input, textarea, select, [contenteditable]:not([contenteditable=false])"; // i18n-ignore: CSS selector

  let confirmingReset = $state(false);

  const focusSearchOnSlash = (event: KeyboardEvent) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest(EDITABLE_TARGETS)) return;

    event.preventDefault();
    ui.focus.toSearch();
  };

  const clearSearch = () => {
    ui.search("");
    ui.focus.toSearch();
  };

  const reset = () => {
    confirmingReset = false;
    draft.selection.clear();
    actions.reset();
  };

  const returnFocus = (event: Event) => {
    event.preventDefault();
    ui.focus.toMoreOptions();
  };
</script>

<svelte:window onkeydown={focusSearchOnSlash} />

<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
  <SummarySentence />

  <div class="flex shrink-0 items-center gap-2">
    {#if workbench.editable && draft.dirty}
      <Dropdown.Root>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            <button
              {...props}
              type="button"
              class="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:order-last"
              aria-label={m.slack_import_workbench_more()}
              {@attach ui.focus.moreOptions}
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </button>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content align="end" class="min-w-44">
          <Dropdown.Item onSelect={() => (confirmingReset = true)}>
            <RotateCcw class="mr-2" aria-hidden="true" />
            <span>{m.slack_import_reset_action()}</span>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    {/if}

    <div class="relative min-w-0 flex-1 lg:w-72 lg:flex-none">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="search"
        class="h-9 w-full rounded-md border border-input bg-background pl-8 pr-9 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
        value={ui.query}
        placeholder={m.slack_import_search_label()}
        aria-label={m.slack_import_search_label()}
        aria-keyshortcuts="/"
        oninput={(event) => ui.search(event.currentTarget.value)}
        onkeydown={(event) => event.key === "Escape" && ui.search("")}
        {@attach ui.focus.searchInput}
      >
      {#if ui.query.length > 0}
        <button
          type="button"
          class="absolute right-1 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.slack_import_search_clear()}
          onclick={clearSearch}
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      {:else}
        <kbd
          class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border/70 px-1.5 font-mono text-[11px] leading-4 text-muted-foreground max-lg:hidden"
          aria-hidden="true"
          >/</kbd
        >
      {/if}
    </div>
  </div>
</div>

<AlertDialog.Root bind:open={confirmingReset}>
  <AlertDialog.Content onCloseAutoFocus={returnFocus}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.slack_import_reset_title()}</AlertDialog.Title>
      <AlertDialog.Description>{m.slack_import_reset_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action onclick={reset}>{m.slack_import_reset_confirm()}</AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
