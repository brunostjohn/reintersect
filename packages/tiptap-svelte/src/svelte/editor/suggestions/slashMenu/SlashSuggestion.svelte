<script lang="ts">
  import type { LinearIssueSearchFilter } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { ReferenceSearchExports } from "#svelte/nodes/externalReference/providers/index.ts";
  import type { SlashMenuItem } from "./types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { hasContext } from "svelte";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
  import { referenceSearchFor } from "#svelte/nodes/externalReference/providers/index.ts";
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
  const zero = hasContext(ZERO_CONTEXT_KEY);
  const requested = $derived(referenceSearchFor(query));
  const active = $derived(
    adapter && requested?.command.available({ adapter, zero })
      ? { adapter, command: requested.command, query: requested.query }
      : undefined,
  );
  const Search = $derived(active?.command.Search);
  let filter = $state<LinearIssueSearchFilter>("all");
  let menu = $state<SlashMenu>();
  let search = $state<ReferenceSearchExports>();

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    if (active) {
      return (
        search?.onKeyDown(props) ??
        ["Enter", "Tab", "ArrowUp", "ArrowDown", "Escape"].includes(props.event.key)
      );
    }

    return menu?.onKeyDown(props) ?? false;
  };
</script>

{#if active && Search}
  {#key active.adapter.scopeKey(active.command.provider)}
    <Search
      bind:this={search}
      {editor}
      {range}
      adapter={active.adapter}
      bind:filter
      query={active.query}
      dismiss={onNoResultsSelect}
    />
  {/key}
{:else}
  <SlashMenu bind:this={menu} {editor} {items} {range} {menuLabel} {onNoResultsSelect} />
{/if}
