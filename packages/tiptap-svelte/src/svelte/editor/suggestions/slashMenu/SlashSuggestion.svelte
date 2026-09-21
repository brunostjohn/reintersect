<script lang="ts">
  import type { LinearIssueSearchFilter } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { SlashMenuItem } from "./types";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
  import LinearSearch from "./LinearSearch.svelte";
  import { linearSearchQuery } from "./linear";
  import SlashMenu from "./SlashMenu.svelte";

  interface Props {
    editor: Editor;
    items: SlashMenuItem[];
    range: Range;
    query: string;
    menuLabel: string;
    onNoResultsSelect: () => void;
  }

  const { editor, items, range, query, menuLabel, onNoResultsSelect }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  const searchQuery = $derived(linearSearchQuery(query));
  let filter = $state<LinearIssueSearchFilter>("all");
  let menu = $state<SlashMenu>();
  let search = $state<LinearSearch>();

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    if (searchQuery !== undefined && adapter?.searchQueryOptions) {
      return (
        search?.onKeyDown(props) ??
        ["Enter", "Tab", "ArrowUp", "ArrowDown", "Escape"].includes(props.event.key)
      );
    }

    return menu?.onKeyDown(props) ?? false;
  };
</script>

{#if searchQuery !== undefined && adapter?.searchQueryOptions}
  {#key adapter.scopeKey()}
    <LinearSearch
      bind:this={search}
      {editor}
      {range}
      {adapter}
      bind:filter
      query={searchQuery}
      dismiss={onNoResultsSelect}
    />
  {/key}
{:else}
  <SlashMenu bind:this={menu} {editor} {items} {range} {menuLabel} {onNoResultsSelect} />
{/if}
