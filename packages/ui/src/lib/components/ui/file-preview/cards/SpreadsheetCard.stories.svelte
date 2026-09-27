<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import SpreadsheetCard from "./SpreadsheetCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/SpreadsheetCard",
    component: SpreadsheetCard,
    tags: ["autodocs"],
  });

  const MIB = 1024 * 1024;

  interface Fixture {
    url: string;
    fileName: string;
    mimeType: string;
    size: number;
  }

  const fixtureFile = (fixture: Fixture, id: string): FilePreviewFile => ({
    id,
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  });

  const xlsx = fixtureFile(FILE_PREVIEW_FIXTURES.xlsx, "story-xlsx");
  const ods = fixtureFile(FILE_PREVIEW_FIXTURES.ods, "story-ods");
  const csv = fixtureFile(FILE_PREVIEW_FIXTURES.csv, "story-csv");

  const csvRows = [
    "name,team,note",
    ...Array.from(
      { length: 400 },
      (_, index) => `Person ${index},Team ${index % 7},"Line one\nline ""two"""`,
    ),
  ];
  const csvText = csvRows.join("\n");

  const csvPartialPreview: FilePreviewFile = {
    id: "story-csv-preview-partial",
    fileName: "people.csv",
    mimeType: "text/csv",
    size: new TextEncoder().encode(csvText).length,
    urls: {
      inline: `data:text/csv;charset=utf-8,${encodeURIComponent(csvText)}`,
      content: "direct",
    },
    textPreview: { text: csvRows.slice(0, 40).join("\n"), complete: false },
  };

  const smallCsv = 'name,role\nAda,"Engineer, first"\nGrace,Admiral\n';

  const csvCompletePreview: FilePreviewFile = {
    id: "story-csv-preview-complete",
    fileName: "crew.csv",
    mimeType: "text/csv",
    size: new TextEncoder().encode(smallCsv).length,
    urls: { inline: "https://preview.invalid/never-fetched.csv", content: "direct" },
    textPreview: { text: smallCsv, complete: true },
  };

  const largeFile: FilePreviewFile = {
    ...xlsx,
    id: "story-xlsx-large",
    size: 50 * MIB,
    urls: { inline: `${xlsx.urls.inline}?too-large`, content: "direct" },
  };

  const staticFile: FilePreviewFile = {
    ...xlsx,
    id: "story-xlsx-static",
    urls: { inline: `${xlsx.urls.inline}?static`, content: "direct" },
  };
</script>

<Story name="Xlsx" asChild>
  <FilePreviewStoryFrame
    ><SpreadsheetCard file={xlsx} source="read_only" live /></FilePreviewStoryFrame
  >
</Story>

<Story name="Ods" asChild>
  <FilePreviewStoryFrame
    ><SpreadsheetCard file={ods} source="read_only" live /></FilePreviewStoryFrame
  >
</Story>

<Story name="Csv" asChild>
  <FilePreviewStoryFrame
    ><SpreadsheetCard file={csv} source="read_only" live /></FilePreviewStoryFrame
  >
</Story>

<Story name="CsvPreview" asChild>
  <FilePreviewStoryFrame>
    <div class="flex flex-col gap-4">
      <SpreadsheetCard file={csvPartialPreview} source="read_only" live />
      <SpreadsheetCard file={csvCompletePreview} source="read_only" live />
    </div>
  </FilePreviewStoryFrame>
</Story>

<Story name="CsvPreviewStatic" asChild>
  <FilePreviewStoryFrame>
    <SpreadsheetCard file={csvPartialPreview} source="read_only" live={false} />
  </FilePreviewStoryFrame>
</Story>

<Story name="TooLarge" asChild>
  <FilePreviewStoryFrame>
    <SpreadsheetCard file={largeFile} source="read_only" live />
  </FilePreviewStoryFrame>
</Story>

<Story name="Static" asChild>
  <FilePreviewStoryFrame>
    <SpreadsheetCard file={staticFile} source="read_only" live={false} />
  </FilePreviewStoryFrame>
</Story>
