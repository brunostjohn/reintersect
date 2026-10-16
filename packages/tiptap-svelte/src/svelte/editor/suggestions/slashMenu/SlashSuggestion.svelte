<script lang="ts">
  import type { LinearIssueSearchFilter } from "@reintersect/effect/schema";
  import type { Editor, Range } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { SlashMenuSegment } from "./segments";
  import type { ReferenceSearchExports, SlashMenuItem } from "./types";
  import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { hasContext } from "svelte";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
  import {
    IntegrationSearch,
    integrationSearchFor,
    useIntegrationSlashAdapter,
  } from "./integration";
  import { referenceSearchFor } from "./referenceCommands";
  import SlashMenu from "./SlashMenu.svelte";

  interface Props {
    editor: Editor;
    items: SlashMenuItem[];
    range: Range;
    query: string;
    menuLabel: string;
    segments?: ReadonlyArray<SlashMenuSegment>;
    onNoResultsSelect: () => void;
  }

  const {
    editor,
    items,
    range,
    query,
    menuLabel,
    segments = [],
    onNoResultsSelect,
  }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  const zero = hasContext(ZERO_CONTEXT_KEY);
  const requested = $derived(referenceSearchFor(query));
  const active = $derived(
    adapter && requested?.command.available({ adapter, zero })
      ? { adapter, command: requested.command, query: requested.query }
      : undefined,
  );
  const Search = $derived(active?.command.Search);
  const integrations = useIntegrationSlashAdapter();
  const integration = $derived(
    active || !integrations || !editor.schema.nodes[INTEGRATION_BLOCK]
      ? undefined
      : integrationSearchFor(integrations, query),
  );
  let filter = $state<LinearIssueSearchFilter>("all");
  let menu = $state<SlashMenu>();
  let search = $state<ReferenceSearchExports>();

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    if (active || integration) {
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
{:else if integration && integrations}
  {#key integration.app.appId}
    <IntegrationSearch
      bind:this={search}
      {editor}
      {range}
      adapter={integrations}
      app={integration.app}
      query={integration.query}
      dismiss={onNoResultsSelect}
    />
  {/key}
{:else}
  <SlashMenu bind:this={menu} {editor} {items} {range} {menuLabel} {segments} {onNoResultsSelect} />
{/if}
