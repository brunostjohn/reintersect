<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/File",
    component: BlockUiDataStoryHarness,
  });

  const POPULATED = [
    node("uiFile", {
      name: "Q3 board report.pdf",
      href: "https://files.example.com/q3-board-report.pdf",
      sizeBytes: 2_480_000,
      mimeType: "application/pdf",
    }),
    node("uiFile", {
      name: "customers-export.csv",
      href: "https://files.example.com/customers-export.csv",
      sizeBytes: 84_211,
    }),
    node("uiFile", {
      name: "release-notes.md",
      href: "https://files.example.com/release-notes.md",
    }),
  ];

  const EDGE_CASES = [
    node("uiFile", {
      name: "an-extremely-long-file-name-exported-from-the-analytics-warehouse-at-midnight-utc.parquet",
      href: "https://files.example.com/export.parquet",
      sizeBytes: 9_812_345_678,
    }),
    node("uiFile", { name: "LICENSE", href: "https://files.example.com/LICENSE", sizeBytes: 0 }),
    node("uiFile", {
      name: "1.7976931348623157e+308",
      href: "https://files.example.com/export",
      mimeType: "text/csv",
    }),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Edge cases" args={{ content: EDGE_CASES, width: "narrow" }} />
<Story name="Dark" args={{ content: POPULATED, theme: "dark" }} />
