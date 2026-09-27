<script lang="ts" module>
  import type { WorkbookPreview } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array, Effect } from "effect";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import { loadSpreadsheetFile } from "#lib/components/ui/file-preview/loaders/spreadsheet.js";
  import SpreadsheetGrid from "./SpreadsheetGrid.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/SpreadsheetGrid",
    component: SpreadsheetGrid,
    tags: ["autodocs"],
  });

  const truncatedWorkbook: WorkbookPreview = {
    sheets: [
      {
        name: "Events",
        rows: Array.makeBy(6000, (row) =>
          Array.makeBy(6, (column) => (row === 0 ? `Column ${column + 1}` : `${row * 6 + column}`)),
        ),
        truncated: true,
      },
    ],
  };
</script>

<script lang="ts">
  let fixtureWorkbook = $state.raw<WorkbookPreview>();

  $effect(() =>
    Effect.runCallback(
      loadSpreadsheetFile({
        urls: { inline: FILE_PREVIEW_FIXTURES.xlsx.url, content: "direct" },
        format: "sheetjs",
      }).pipe(
        Effect.tap((workbook) =>
          Effect.sync(() => {
            fixtureWorkbook = workbook;
          }),
        ),
        Effect.ignore,
      ),
    ),
  );
</script>

<Story name="TwoSheets" asChild>
  <div class="h-[32rem] w-full border">
    {#if fixtureWorkbook}
      <SpreadsheetGrid workbook={fixtureWorkbook} onfailure={() => undefined} />
    {/if}
  </div>
</Story>

<Story name="Truncated" asChild>
  <div class="h-[32rem] w-full border">
    <SpreadsheetGrid workbook={truncatedWorkbook} onfailure={() => undefined} />
  </div>
</Story>
