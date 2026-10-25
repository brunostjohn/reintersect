<script lang="ts">
  import type { StorySheet } from "$lib/story/types";
  import {
    SNAPSHOT_COLUMNS,
    SNAPSHOT_ROWS,
    sheetRows,
    sheetWidth,
  } from "$lib/components/replica/files/sheet";

  interface Props {
    sheet: StorySheet;
  }

  const { sheet }: Props = $props();

  const visible = $derived(
    sheetRows(sheet, sheet.sheets[0])
      .slice(0, SNAPSHOT_ROWS)
      .map((row) => row.slice(0, SNAPSHOT_COLUMNS)),
  );
  const columns = $derived(sheetWidth(visible));
  const rows = $derived(
    visible.map((row) => Array.from({ length: columns }, (_, column) => row[column] ?? "")),
  );
</script>

<div class="pointer-events-none w-full overflow-hidden bg-background">
  <table class="w-full table-fixed border-collapse font-mono text-[11px] leading-5 tabular-nums">
    <tbody>
      {#each rows as row, rowIndex (rowIndex)}
        <tr
          class={rowIndex === 0 ? "bg-muted font-semibold text-foreground" : "text-muted-foreground"}
        >
          {#each row as cell, column (column)}
            <td class="truncate border-b border-r border-border px-1.5 last:border-r-0">{cell}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
