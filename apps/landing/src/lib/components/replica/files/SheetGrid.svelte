<script module lang="ts">
  const FRAME_CELL_CLASS =
    "overflow-hidden border-l border-t border-border bg-muted text-center text-muted-foreground";
  const DATA_CELL_CLASS =
    "overflow-hidden border-l border-t border-border p-1 text-center leading-[1em]";
  const FOCUS_FIRST_ROW = 1;
  const FOCUS_LAST_ROW = 4;
</script>

<script lang="ts">
  import type { StorySheet } from "$lib/story/types";
  import { columnLetter, sheetRows, sheetWidth } from "$lib/components/replica/files/sheet";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    sheet: StorySheet;
    activeSheet: string;
    scrollX?: number;
  }

  const { sheet, activeSheet, scrollX = 0 }: Props = $props();

  const rows = $derived(sheetRows(sheet, activeSheet));
  const columns = $derived(sheetWidth(rows));
  const letters = $derived(Array.from({ length: columns }, (_, index) => columnLetter(index)));
  const groups = $derived([
    { key: "head", target: undefined, start: 0, rows: rows.slice(0, FOCUS_FIRST_ROW) },
    {
      key: "focus",
      target: TARGETS.sheetRows,
      start: FOCUS_FIRST_ROW,
      rows: rows.slice(FOCUS_FIRST_ROW, FOCUS_LAST_ROW),
    },
    { key: "tail", target: undefined, start: FOCUS_LAST_ROW, rows: rows.slice(FOCUS_LAST_ROW) },
  ]);
  const pan = $derived(
    scrollX > 0 ? `translateX(calc(${scrollX} * min(0px, 100cqw - 100%)))` : undefined,
  );
</script>

<div class="flex h-full min-h-0 flex-col">
  <div class="flex h-10 shrink-0 items-stretch border-b border-border px-2">
    {#each sheet.sheets as name (name)}
      <span
        class={[
          "flex items-center whitespace-nowrap border-b-2 px-3 text-[13px]",
          name === activeSheet
            ? "border-foreground font-medium text-foreground"
            : "border-transparent text-muted-foreground",
        ]}
        >{name}</span
      >
    {/each}
  </div>

  <div class="min-h-0 flex-1 overflow-hidden [container-type:inline-size]">
    <div class="inline-block pb-[3px] pr-[3px]" style:transform={pan}>
      <table
        class="w-0 table-fixed border-separate border-spacing-0 whitespace-nowrap border-b border-r border-border bg-background text-xs text-foreground"
      >
        <colgroup>
          <col class="w-[50px]">
          {#each letters as letter (letter)}
            <col class="w-[100px]">
          {/each}
        </colgroup>
        <thead>
          <tr>
            <td class={[FRAME_CELL_CLASS, "p-0.5"]}></td>
            {#each letters as letter (letter)}
              <td class={[FRAME_CELL_CLASS, "p-0.5"]}>{letter}</td>
            {/each}
          </tr>
        </thead>
        {#each groups as group (group.key)}
          <tbody data-demo={group.target}>
            {#each group.rows as row, index (group.start + index)}
              <tr>
                <td class={[FRAME_CELL_CLASS, "p-1 leading-[1em]"]}>{group.start + index + 1}</td>
                {#each letters as letter, column (letter)}
                  <td class={DATA_CELL_CLASS}>{row[column] ?? ""}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        {/each}
      </table>
    </div>
  </div>
</div>
