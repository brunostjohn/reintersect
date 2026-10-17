<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type {
    IntegrationSearchResult,
    IntegrationSlashAdapter,
    IntegrationSlashApp,
  } from "./types.ts";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants } from "@reintersect/ui/components/Button";
  import { COMPACT_MENU_CONTENT_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { getAllContexts, untrack } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import SearchShimmer from "#svelte/editor/suggestions/slashMenu/SearchShimmer.svelte";
  import {
    cycleFilter,
    useReferenceSearchSelection,
  } from "#svelte/editor/suggestions/slashMenu/useReferenceSearchSelection.svelte.ts";
  import StatusIcon from "#svelte/nodes/blockUi/data/status/StatusIcon.svelte";
  import IntegrationAppMark from "#svelte/nodes/externalReference/providers/integration/IntegrationAppMark.svelte";
  import { highlightSubsequence } from "#svelte/nodes/mention/suggestionState.svelte.ts";
  import { getIntegrationInsertTarget } from "./adapter.ts";
  import { insertWhenReady, integrationReferenceNodes } from "./insert.ts";
  import { integrationSearchFor } from "./items.ts";
  import { useIntegrationSearch } from "./useIntegrationSearch.svelte.ts";

  interface Props {
    editor: Editor;
    range: Range;
    adapter: IntegrationSlashAdapter;
    app: IntegrationSlashApp;
    query: string;
    dismiss: () => void;
  }

  const { editor, range, adapter, app, query, dismiss }: Props = $props();

  const menuId = $props.id();
  const contexts = getAllContexts();
  const kinds = $derived(app.kinds.map((entry) => ({ value: entry.kind, label: entry.title })));

  let selectedKind = $state(untrack(() => app.kinds[0]?.kind ?? ""));

  const kind = $derived(app.kinds.find((entry) => entry.kind === selectedKind) ?? app.kinds[0]);
  const search = useIntegrationSearch({
    adapter: () => adapter,
    appId: () => app.appId,
    kind: () => kind?.kind ?? "",
    query: () => query,
  });
  const { term, results, waiting, failure } = $derived(search.current);
  const resultId = (index: number) => `${menuId}-result-${index}`;
  const actionIds = $derived([
    ...results.map((_, index) => resultId(index)),
    ...(failure && !search.query.isFetching ? [`${menuId}-retry`] : []),
  ]);
  const selection = useReferenceSearchSelection({
    editor: () => editor,
    menuId,
    identity: () => `${app.appId}:${kind?.kind}:${term}`,
    actionIds: () => actionIds,
    fallbackId: () => actionIds[0] ?? `${menuId}-kind-${kind?.kind}`,
    dismiss: () => dismiss(),
    onTab: (event) =>
      cycleFilter(kinds, selectedKind, event, (next) => {
        selectedKind = next;
      }),
  });
  const selectedId = $derived(selection.selectedId);

  const selectResult = (result: IntegrationSearchResult) => {
    if (editor.isDestroyed || kind === undefined) return;
    if (range.to > editor.state.doc.content.size || range.from < 0) return;

    const typed = integrationSearchFor(
      adapter,
      editor.state.doc.textBetween(range.from, range.to).slice(1),
    );

    if (typed?.app.appId !== app.appId) return;

    const chosen = kind;

    void insertWhenReady({
      editor,
      range,
      content: adapter
        .resolveReference({
          app,
          kind: chosen,
          result,
          target: getIntegrationInsertTarget(contexts),
        })
        .then((placement) =>
          placement === undefined
            ? undefined
            : integrationReferenceNodes({ editor, kind: chosen, placement }),
        ),
    });
    dismiss();
  };

  const { onKeyDown: handleMenuKey } = selection;

  export const onKeyDown = handleMenuKey;
</script>

<div
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex max-h-[var(--suggestion-available-height,24rem)] w-[min(24rem,calc(100vw-1rem))] min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] flex-col overflow-hidden")}
  data-vaul-no-drag
  role="menu"
  id={menuId}
  aria-label={m.integration_blocks_search_results_label({ app: app.name })}
>
  <div class="flex shrink-0 items-center gap-2 px-2 pb-1 pt-2">
    <IntegrationAppMark
      app={{ name: app.name, iconUrl: app.iconUrl, iconSrcset: app.iconSrcset }}
      size="label"
    />
    <span class="min-w-0 truncate text-xs font-medium text-primary">{app.name}</span>
  </div>
  {#if kinds.length > 1}
    <div
      class="flex shrink-0 items-center gap-1 overflow-x-auto px-1 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {#each kinds as item (item.value)}
        <button
          type="button"
          tabindex="-1"
          role="menuitemradio"
          id={`${menuId}-kind-${item.value}`}
          aria-checked={kind?.kind === item.value}
          class={cn("shrink-0 rounded-md px-2 py-1 text-[0.7rem] font-medium transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring", kind?.kind === item.value ? "bg-muted/70 text-primary" : "text-muted-foreground hover:bg-muted/40 hover:text-primary")}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => {
            selectedKind = item.value;
          }}
        >
          {item.label}
        </button>
      {/each}
    </div>
  {/if}
  <SuggestionScrollArea class="max-h-72">
    {#if waiting}
      <SearchShimmer label={m.integration_blocks_search_searching_status({ app: app.name })} />
    {:else if failure}
      <div class="px-4 py-6 text-center" role="status">
        <p class="text-sm font-medium">{m.common_feedback_search_unavailable()}</p>
        <p class="mt-1 text-xs text-muted-foreground">
          {m.common_feedback_keep_typing_or_try_again()}
        </p>
        <button
          type="button"
          role="menuitem"
          id={`${menuId}-retry`}
          tabindex="-1"
          disabled={search.query.isFetching}
          class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "mt-4 text-xs text-muted-foreground", selectedId === `${menuId}-retry` && "bg-muted/50 text-primary")}
          onmousedown={(event) => event.preventDefault()}
          onclick={search.retry}
          onmouseenter={() => selection.select(`${menuId}-retry`)}
        >
          {m.common_actions_try_again()}
        </button>
      </div>
    {:else if results.length === 0}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">
          {term === "" ? m.integration_blocks_search_prompt({ app: app.name }) : m.integration_blocks_search_no_results({ app: app.name })}
        </p>
      </div>
    {:else}
      <div class="p-0.5 pt-1">
        {#each results as result, index (result.url)}
          {@const id = resultId(index)}
          <button
            type="button"
            role="menuitem"
            {id}
            tabindex="-1"
            {@attach (element) => { if (id === selectedId) element.scrollIntoView?.({ block: "nearest" }); }}
            class={cn("group flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring", id === selectedId && "bg-muted/50")}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => selectResult(result)}
            onpointermove={(event) => { if (event.pointerType === "mouse") selection.select(id); }}
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium leading-tight">
                {#each highlightSubsequence(result.title, term) as part, partIndex (partIndex)}
                  <span class:text-foreground={part.matched} class:font-bold={part.matched}
                    >{part.text}</span
                  >
                {/each}
              </span>
              {#if result.status || result.subtitle}
                <span
                  class="mt-[3px] flex items-center gap-1.5 text-xs leading-tight text-muted-foreground"
                >
                  {#if result.status}
                    <StatusIcon state={result.status.state} class="size-3" />
                  {/if}
                  <span class="truncate"
                    >{[result.status?.label, result.subtitle].filter(Boolean).join(" · ")}</span
                  >
                </span>
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </SuggestionScrollArea>
  <span class="sr-only" role="status"
    >{search.query.isFetching ? m.integration_blocks_search_searching_status({ app: app.name }) : m.integration_blocks_search_results_loaded({ count: results.length })}</span
  >
</div>
