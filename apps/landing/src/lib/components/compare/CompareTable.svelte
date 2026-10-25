<script lang="ts">
  import type { CompareRow } from "$lib/copy/types";
  import { type Snippet, tick } from "svelte";
  import CopySegments from "$lib/components/CopySegments.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import CompareRefs from "./CompareRefs.svelte";
  import "$lib/components/cta/cta.css";
  import "./compare-table.css";

  interface Fold {
    after: number;
    showAll: string;
    showLess: string;
  }

  interface Props {
    labelledBy: string;
    columns: readonly string[];
    rows: readonly CompareRow[];
    fold?: Fold;
    columnLabels?: readonly Snippet[];
  }

  const { labelledBy, columns, rows, fold, columnLabels }: Props = $props();

  let table = $state<HTMLTableElement>();
  let unfolded = $state(false);

  const tableId = $derived(`${labelledBy}-rows`);
  const foldAfter = $derived(fold === undefined || unfolded ? rows.length : fold.after);

  const toggle = async () => {
    unfolded = !unfolded;
    await tick();

    if (unfolded) {
      table?.querySelector<HTMLElement>("[data-revealed]")?.focus();
      return;
    }

    const heading = document.getElementById(labelledBy);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (heading && heading.getBoundingClientRect().top < 0) {
      heading.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  };
</script>

<div class="compare-table-wrap" data-folded={(fold !== undefined && !unfolded) || undefined}>
  <table
    bind:this={table}
    id={tableId}
    class="compare-table"
    aria-labelledby={labelledBy}
    data-columns={columns.length}
  >
    <colgroup>
      <col class="compare-col-label">
      {#each columns as column (column)}
        <col>
      {/each}
    </colgroup>
    <thead>
      <tr>
        <td></td>
        {#each columns as column, index (column)}
          {@const columnLabel = columnLabels?.[index]}
          <th scope="col">
            {#if columnLabel}
              <span class="compare-column-label">{@render columnLabel()}</span>
            {:else}
              {column}
            {/if}
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as row, rowIndex (row.id)}
        {@const revealed = fold !== undefined && rowIndex === fold.after}
        <tr data-folded={rowIndex >= foldAfter || undefined}>
          <th
            scope="row"
            tabindex={revealed ? -1 : undefined}
            data-revealed={revealed || undefined}
          >
            {row.label}
          </th>
          {#each row.cells as cell, index (index)}
            {@const refs = cell.sources ?? []}
            {@const columnLabel = columnLabels?.[index]}
            <td data-column={columns[index]} data-labelled={columnLabel ? "" : undefined}>
              {#if columnLabel}
                <span class="compare-column-label compare-cell-label" aria-hidden="true">
                  {@render columnLabel()}
                </span>
              {/if}
              <CopySegments text={cell.text} surface="compare" /><CompareRefs ids={refs} />
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if fold !== undefined}
    <button
      type="button"
      class="cta-button compare-table-toggle"
      data-tone="quiet"
      aria-controls={tableId}
      aria-expanded={unfolded}
      onclick={toggle}
    >
      {unfolded ? fold.showLess : fold.showAll}
      <Icon id="chevron-down" size={16} class="compare-table-toggle-icon" />
    </button>
  {/if}
</div>
