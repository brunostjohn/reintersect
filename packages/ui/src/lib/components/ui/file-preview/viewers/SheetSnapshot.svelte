<script lang="ts">
  import type { SheetPreview } from "#lib/components/ui/file-preview/types.js";
  import { Array } from "effect";

  interface Props {
    sheet: SheetPreview;
  }

  const { sheet }: Props = $props();

  const SNAPSHOT_ROWS = 16;

  const visible = $derived(sheet.rows.slice(0, SNAPSHOT_ROWS).map((row) => row.slice(0, 5)));
  const columns = $derived(Array.reduce(visible, 1, (widest, row) => Math.max(widest, row.length)));
  const rows = $derived(visible.map((row) => Array.makeBy(columns, (column) => row[column] ?? "")));
</script>

<div class="pointer-events-none w-full overflow-hidden bg-background" aria-hidden="true">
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
