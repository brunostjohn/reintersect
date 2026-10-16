<script lang="ts">
  import type { TableCellView, TableColumn } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { m } from "@reintersect/copy/messages";
  import { numberCellText, timeLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Option } from "effect";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import Badge from "#svelte/nodes/blockUi/data/badge/Badge.svelte";
  import Person from "#svelte/nodes/blockUi/data/person/Person.svelte";
  import Status from "#svelte/nodes/blockUi/data/status/Status.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";

  interface Props {
    view: TableCellView;
    column: TableColumn;
    textRole?: "cell" | "title";
  }

  const { view, column, textRole = "cell" }: Props = $props();

  const hydration = useContentHydration();
</script>

{#if view.kind === "text"}
  <BlockUiLabel labelRole={textRole} text={view.text} />
{:else if view.kind === "number"}
  {@const formatted = numberCellText({ value: view.value, column, hydrated: hydration.current })}
  <span class="whitespace-nowrap tabular-nums" title={formatted.exact} data-cell="number">
    {#if formatted.compact}
      <span aria-hidden="true">{formatted.text}</span>
      <span class="sr-only">{formatted.exact}</span>
    {:else}
      {formatted.text}
    {/if}
  </span>
{:else if view.kind === "status"}
  <Status attrs={view} />
{:else if view.kind === "person"}
  <Person attrs={view.person} />
{:else if view.kind === "time"}
  {@const label = timeLabel({
    datetime: view.datetime,
    format: view.dateOnly ? "date" : "datetime",
    now: Date.now(),
    hydrated: hydration.current,
  })}
  {#if Option.isSome(label)}
    <time datetime={view.datetime} title={label.value.title} class="whitespace-nowrap tabular-nums"
      >{label.value.label}</time
    >
  {/if}
{:else if view.kind === "badge"}
  <Badge attrs={view} />
{:else if view.kind === "link"}
  <span class="break-words" data-cell="link"
    ><a href={view.href} target="_blank" rel="noopener noreferrer"
      >{view.label}<span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span></a
    ></span
  >
{/if}
