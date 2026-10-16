<script lang="ts">
  import type { Component } from "svelte";
  import type { CommandOptionEntry } from "./commandOptionEntries.svelte.ts";
  import type {
    IntegrationCommandApp,
    IntegrationCommandOption,
    IntegrationSlashCommand,
  } from "./types.ts";
  import Check from "@lucide/svelte/icons/check";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Plus from "@lucide/svelte/icons/plus";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import {
    MENU_ADD_TILE_CLASS,
    MENU_LABEL_CLASS,
    MENU_ROW_CLASS,
    MENU_ROW_DESCRIPTION_CLASS,
    MENU_ROW_ICON_CLASS,
    MENU_ROW_TEXT_CLASS,
    MENU_ROW_TITLE_CLASS,
  } from "#svelte/editor/suggestions/slashMenu/menuRow.ts";
  import SearchShimmer from "#svelte/editor/suggestions/slashMenu/SearchShimmer.svelte";
  import StatusIcon from "#svelte/nodes/blockUi/data/status/StatusIcon.svelte";
  import MentionVisual from "#svelte/nodes/mention/MentionVisual.svelte";
  import { useCommandOptionEntries } from "./commandOptionEntries.svelte.ts";

  interface Props {
    app: IntegrationCommandApp;
    command: IntegrationSlashCommand;
    option?: IntegrationCommandOption;
    query: string;
    selected?: string;
    listId: string;
    aboutId: string;
    more?: ReadonlyArray<IntegrationCommandOption>;
    onPick: (entry: CommandOptionEntry) => void;
    onAdd?: (option: IntegrationCommandOption) => void;
  }

  const {
    app,
    command,
    option,
    query,
    selected,
    listId,
    aboutId,
    more = [],
    onPick,
    onAdd,
  }: Props = $props();

  const filter = $derived(selected === undefined ? query : "");
  const source = useCommandOptionEntries({
    app: () => app,
    option: () => option,
    query: () => filter,
  });
  const entries = $derived(source.entries);
  const rows = $derived(entries.length + more.length);
  const listed = $derived(source.status !== "text");
  const marker = $derived.by(() => {
    if (option === undefined) return app.name;

    return option.required ? m.app_commands_option_required() : m.app_commands_option_optional();
  });

  let activeIndex = $state(0);
  let navigated = $state(false);

  const active = $derived(Math.max(0, Math.min(activeIndex, rows - 1)));
  const rowId = (index: number) => `${listId}-${index}`;
  const highlighted = (index: number) =>
    index === active && (navigated || (index < entries.length && selected === undefined));

  $effect(() => {
    void filter;
    activeIndex = 0;
    navigated = false;
  });

  const move = (offset: number) => {
    activeIndex = (active + offset + rows) % rows;
    navigated = true;
  };

  const commit = () => {
    if (active >= entries.length) {
      if (navigated) onAdd?.(more[active - entries.length]);

      return navigated;
    }

    if (!navigated && filter.trim() === "") return false;

    onPick(entries[active]);

    return true;
  };

  const accepting = (event: KeyboardEvent) =>
    event.key === "Enter" || (event.key === "Tab" && !event.shiftKey);

  export const hasRows = () => rows > 0;

  export const activeOptionId = () => (rows > 0 && highlighted(active) ? rowId(active) : undefined);

  export const onKeyDown = (event: KeyboardEvent) => {
    if (rows === 0) return false;

    if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowUp") move(-1);
    else if (!(accepting(event) && commit())) return false;

    event.preventDefault();
    return true;
  };
</script>

{#snippet statusRow(Icon: Component<{ class?: string }>, title: string, description?: string)}
  <div class={cn(MENU_ROW_CLASS, "mx-1 w-auto hover:bg-transparent")} role="status">
    <span class={MENU_ROW_ICON_CLASS}><Icon class="size-4 text-muted-foreground" /></span>
    <span class={MENU_ROW_TEXT_CLASS}>
      <span class={cn(MENU_ROW_TITLE_CLASS, "truncate")}>{title}</span>
      {#if description}
        <span class={cn(MENU_ROW_DESCRIPTION_CLASS, "truncate")}>{description}</span>
      {/if}
    </span>
  </div>
{/snippet}

<div class="flex min-h-0 min-w-0 flex-col" data-vaul-no-drag>
  <div id={aboutId} class="flex min-h-11 shrink-0 flex-col justify-center px-3 py-[5px]">
    <p class="flex min-w-0 items-center gap-2">
      <span class={cn(MENU_ROW_TITLE_CLASS, "min-w-0 [overflow-wrap:anywhere]")}
        >{option?.name ?? command.name}</span
      >
      <span class={cn(MENU_LABEL_CLASS, "shrink-0")}>{marker}</span>
    </p>
    <p class={cn(MENU_ROW_DESCRIPTION_CLASS, "[overflow-wrap:anywhere]")}>
      {option?.description ?? command.description}
    </p>
  </div>

  {#if listed || more.length > 0}
    <SuggestionScrollArea class="min-h-0">
      {#if source.status === "loading" && entries.length === 0}
        <SearchShimmer label={m.app_commands_option_searching({ option: option?.name ?? "" })} />
      {:else if source.status === "failed" && entries.length === 0}
        {@render statusRow(
          CloudOff,
          m.common_feedback_search_unavailable(),
          m.common_feedback_keep_typing_or_try_again(),
        )}
      {:else if listed && entries.length === 0}
        {@render statusRow(SearchX, m.app_commands_option_no_matches())}
      {/if}

      {#if rows > 0}
        <div
          id={listId}
          role="listbox"
          aria-label={m.app_commands_option_values_label({ option: option?.name ?? command.name })}
          class="p-1 pt-0"
        >
          {#each entries as entry, index (entry.key)}
            <button
              type="button"
              role="option"
              tabindex="-1"
              id={rowId(index)}
              aria-selected={highlighted(index)}
              {@attach (element) => { if (highlighted(index)) element.scrollIntoView?.({ block: "nearest" }); }}
              class={cn(MENU_ROW_CLASS, highlighted(index) && "bg-muted/50")}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => onPick(entry)}
              onpointermove={(event) => { if (event.pointerType === "mouse") activeIndex = index; }}
            >
              {#if entry.mention}
                <span class={MENU_ROW_ICON_CLASS}>
                  <MentionVisual
                    id={entry.mention.id}
                    itemType={entry.mention.type}
                    text={entry.mention.text}
                    imageUrl={entry.mention.imageUrl}
                    emoji={entry.mention.emoji}
                  />
                </span>
              {/if}
              <span class={MENU_ROW_TEXT_CLASS}>
                <span class={cn(MENU_ROW_TITLE_CLASS, "truncate")}>{entry.label}</span>
                {#if entry.status || entry.detail}
                  <span class={cn(MENU_ROW_DESCRIPTION_CLASS, "flex min-w-0 items-center gap-1.5")}>
                    {#if entry.status}
                      <StatusIcon state={entry.status.state} class="size-3 shrink-0" />
                    {/if}
                    <span class="truncate"
                      >{[entry.status?.label, entry.detail].filter(Boolean).join(" · ")}</span
                    >
                  </span>
                {/if}
              </span>
              {#if selected !== undefined && entry.label === selected}
                <Check class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {/if}
            </button>
          {/each}

          {#if more.length > 0}
            <div class={cn(listed && "mt-1 border-t border-border/60 pt-1")}>
              {#each more as extra, offset (extra.name)}
                {@const index = entries.length + offset}
                <button
                  type="button"
                  role="option"
                  tabindex="-1"
                  id={rowId(index)}
                  aria-selected={highlighted(index)}
                  aria-label={m.app_commands_add_option({ option: extra.name })}
                  {@attach (element) => { if (highlighted(index)) element.scrollIntoView?.({ block: "nearest" }); }}
                  class={cn(MENU_ROW_CLASS, highlighted(index) && "bg-muted/50")}
                  onmousedown={(event) => event.preventDefault()}
                  onclick={() => onAdd?.(extra)}
                >
                  <span class={MENU_ADD_TILE_CLASS}
                    ><Plus class="size-3.5" aria-hidden="true" /></span
                  >
                  <span class={MENU_ROW_TEXT_CLASS}>
                    <span class={cn(MENU_ROW_TITLE_CLASS, "truncate")}>{extra.name}</span>
                    <span class={cn(MENU_ROW_DESCRIPTION_CLASS, "truncate")}
                      >{extra.description}</span
                    >
                  </span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </SuggestionScrollArea>
  {/if}
</div>
