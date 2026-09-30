<script lang="ts">
  import type { Editor, Range } from "@tiptap/core";
  import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
  import type { GranolaNoteResult } from "./useGranolaNoteSearch.svelte.ts";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import Folder from "@lucide/svelte/icons/folder";
  import SearchX from "@lucide/svelte/icons/search-x";
  import { m } from "@reintersect/copy/messages";
  import { makeExternalReferenceNode } from "@reintersect/tiptap/isomorphic";
  import { buttonVariants, COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import SuggestionScrollArea from "#svelte/editor/suggestions/SuggestionScrollArea.svelte";
  import GranolaAvatarStack from "#svelte/nodes/externalReference/GranolaAvatarStack.svelte";
  import { useGranolaMembers } from "#svelte/nodes/externalReference/granolaMembers.svelte.ts";
  import { REFERENCE_TAG_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import { highlightSubsequence } from "#svelte/nodes/mention/suggestionState.svelte.ts";
  import { recordReferencePick } from "./referenceFrecency";
  import { granolaSearchQuery } from "./searchQueries";
  import { useGranolaNoteSearch } from "./useGranolaNoteSearch.svelte.ts";
  import { useReferenceSearchSelection } from "./useReferenceSearchSelection.svelte.ts";

  interface Props {
    editor: Editor;
    range: Range;
    adapter: ExternalReferenceAdapter;
    query: string;
    dismiss: () => void;
  }

  const { editor, range, adapter, query, dismiss }: Props = $props();

  const scope = untrack(() => adapter.scopeKey("granola"));
  const menuId = $props.id();
  const search = useGranolaNoteSearch({
    query: () => query,
    scope: () => adapter.scopeKey("granola"),
  });
  const { normalizedQuery, notes, waiting } = $derived(search.current);
  const settingsHref = $derived(adapter.settingsHref("granola"));
  const showSettings = $derived(
    !waiting && notes.length === 0 && normalizedQuery === "" && settingsHref !== undefined,
  );
  const identity = $derived(`${adapter.scopeKey("granola")}:${normalizedQuery}`);
  const directory = useGranolaMembers(() =>
    notes.flatMap(({ meta }) =>
      Array.filterMap(meta.people, ({ email }) => Option.fromNullable(email)),
    ),
  );
  const noteId = (note: GranolaNoteResult) => `${menuId}-note-${note.attrs.identifier}`;
  const actionIds = $derived([
    ...notes.map(noteId),
    ...(showSettings ? [`${menuId}-connect`] : []),
  ]);
  const selection = useReferenceSearchSelection({
    editor: () => editor,
    menuId,
    identity: () => identity,
    actionIds: () => actionIds,
    fallbackId: () => actionIds[0] ?? `${menuId}-empty`,
    dismiss: () => dismiss(),
  });

  const selectNote = (note: GranolaNoteResult) => {
    if (editor.isDestroyed || adapter.scopeKey("granola") !== scope) return;
    if (range.to > editor.state.doc.content.size || range.from < 0) return;
    if (granolaSearchQuery(editor.state.doc.textBetween(range.from, range.to).slice(1)) !== query)
      return;

    const inserted = editor
      .chain()
      .focus()
      .insertContentAt(range, [makeExternalReferenceNode(note.attrs), { type: "text", text: " " }])
      .run();
    if (!inserted) return;

    recordReferencePick({
      provider: "granola",
      scope,
      term: normalizedQuery,
      externalRef: note.externalRef,
    });
    adapter.onReferenceInserted?.({
      provider: "granola",
      source: "search",
      display: "chip",
      url: note.attrs.url,
    });
    dismiss();
  };

  const { onKeyDown: handleMenuKey } = selection;

  export const onKeyDown = handleMenuKey;
</script>

<div
  class={cn(COMPACT_MENU_CONTENT_CLASS, "group flex max-h-[var(--suggestion-available-height,24rem)] w-[min(22rem,calc(100vw-1rem))] min-w-0 max-w-[var(--suggestion-available-width,calc(100vw-1rem))] flex-col overflow-hidden")}
  data-vaul-no-drag
  role="menu"
  id={menuId}
  aria-label={m.editor_references_granola_results_label()}
>
  <SuggestionScrollArea class="max-h-72">
    {#if notes.length > 0}
      <div class="p-0.5 pt-1">
        {#each notes as note (note.attrs.identifier)}
          {@const id = noteId(note)}
          <button
            type="button"
            role="menuitem"
            {id}
            tabindex="-1"
            {@attach (element) => { if (id === selection.selectedId) element.scrollIntoView?.({ block: "nearest" }); }}
            class={cn("group flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring", id === selection.selectedId && "bg-muted/50")}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => selectNote(note)}
            onmouseenter={() => selection.select(id)}
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium leading-tight">
                {#each highlightSubsequence(note.title, normalizedQuery) as part, index (index)}
                  <span class:text-foreground={part.matched} class:font-bold={part.matched}
                    >{part.character}</span
                  >
                {/each}
              </span>
              {#if note.meta.date || note.meta.folders.length > 0 || note.meta.people.length > 0}
                <span
                  class="mt-1 flex min-w-0 items-center gap-2 text-xs leading-tight text-muted-foreground"
                >
                  {#if note.meta.date}
                    <span class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                      <CalendarDays class="size-3.5 shrink-0" aria-hidden="true" />{note.meta.date}
                    </span>
                  {/if}
                  {#each note.meta.folders as folder (folder)}
                    <span
                      class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] bg-muted text-muted-foreground")}
                      title={folder}
                    >
                      <Folder class="size-3 shrink-0" aria-hidden="true" />
                      <span class="truncate">{folder}</span>
                    </span>
                  {/each}
                  {#if note.meta.folderExtra > 0}
                    <span class="shrink-0 tabular-nums">+{note.meta.folderExtra}</span>
                  {/if}
                  {#if note.meta.people.length > 0}
                    <GranolaAvatarStack
                      people={note.meta.people}
                      {directory}
                      max={3}
                      size="size-4 text-[9px]"
                    />
                  {/if}
                </span>
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {:else if waiting}
      <p class="px-2 py-3 text-xs text-muted-foreground" role="status">
        {m.editor_references_granola_searching()}
      </p>
    {:else}
      <div class="px-4 py-7 text-center" role="status">
        <SearchX class="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">
          {normalizedQuery
            ? m.editor_references_granola_no_matches()
            : m.editor_references_granola_empty()}
        </p>
        <p class="mt-1 text-xs text-muted-foreground">
          {normalizedQuery
            ? m.editor_references_granola_no_matches_description()
            : m.editor_references_granola_empty_description()}
        </p>
        {#if showSettings}
          <a
            id={`${menuId}-connect`}
            href={settingsHref}
            tabindex="-1"
            role="menuitem"
            target="_blank"
            rel="noopener noreferrer"
            class={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-4 text-xs", selection.selectedId === `${menuId}-connect` && "bg-secondary/80")}
            onmousedown={(event) => event.preventDefault()}
            onmouseenter={() => selection.select(`${menuId}-connect`)}
            ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.common_labels_workspace_settings()}<span
              class="sr-only"
            >
              {m.common_a11y_opens_in_new_tab()}</span
            ></a
          >
        {/if}
      </div>
    {/if}
  </SuggestionScrollArea>
  <span class="sr-only" role="status"
    >{waiting
      ? m.editor_references_granola_searching_status()
      : m.editor_references_granola_results_loaded({ count: notes.length })}</span
  >
</div>
