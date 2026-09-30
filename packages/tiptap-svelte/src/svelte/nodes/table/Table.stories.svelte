<script module lang="ts">
  import type { TableBarStatus } from "./tableBarStatus.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Data } from "effect";
  import TableBarToolbar from "./TableBarToolbar.svelte";
  import TableEditorStoryHarness from "./TableEditorStoryHarness.svelte";
  import TableStoryHarness from "./TableStoryHarness.svelte";
  import {
    doc,
    EMPTY_TABLE,
    hoverTable,
    INTRO,
    LIMIT_TABLE,
    MANY_ROWS_TABLE,
    MERGED_TABLE,
    NO_HEADER_TABLE,
    OUTRO,
    PLAIN_TABLE,
    placeCaret,
    RICH_TABLE,
    selectCells,
    WIDE_TABLE,
  } from "./tableStoryFixtures.ts";

  const LIGHT = { darkMode: { current: "light" } };
  const DARK = { darkMode: { current: "dark" } };
  const PHONE_WIDTH = 343;

  interface BarStatusOverrides {
    readonly headerRow?: boolean;
    readonly canGrow?: boolean;
    readonly canMerge?: boolean;
    readonly canSplit?: boolean;
  }

  const barStatus = (overrides: BarStatusOverrides) =>
    Data.struct({
      pos: 0,
      editable: true,
      textRange: false,
      headerRow: overrides.headerRow ?? true,
      canGrowColumns: overrides.canGrow ?? true,
      canGrowRows: overrides.canGrow ?? true,
      canMerge: overrides.canMerge ?? false,
      canSplit: overrides.canSplit ?? false,
    });

  const { Story } = defineMeta({ title: "Tiptap/Tables" });
</script>

<script lang="ts">
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";

  const barEditor = createTiptap({ type: "posts", content: doc(INTRO, PLAIN_TABLE) });
</script>

{#snippet bar(status: TableBarStatus)}
  <div class="bg-background p-6 pb-40 text-foreground">
    <TableBarToolbar editor={barEditor.editor} {status} />
    <div hidden><Tiptap controller={barEditor} /></div>
  </div>
{/snippet}

<Story name="Read, plain with header">
  <TableStoryHarness content={doc(INTRO, PLAIN_TABLE, OUTRO)} />
</Story>

<Story name="Read, no header row">
  <TableStoryHarness content={doc(NO_HEADER_TABLE)} />
</Story>

<Story name="Read, empty cells">
  <TableStoryHarness content={doc(EMPTY_TABLE)} />
</Story>

<Story name="Read, wide with scroll fades">
  <TableStoryHarness content={doc(INTRO, WIDE_TABLE, OUTRO)} />
</Story>

<Story name="Read, wide at phone width">
  <TableStoryHarness content={doc(WIDE_TABLE)} width={PHONE_WIDTH} />
</Story>

<Story name="Read, merged cells">
  <TableStoryHarness content={doc(MERGED_TABLE)} />
</Story>

<Story name="Read, mention and link">
  <TableStoryHarness content={doc(RICH_TABLE)} />
</Story>

<Story name="Read, 40 rows">
  <TableStoryHarness content={doc(MANY_ROWS_TABLE)} />
</Story>

<Story name="Read, in a reply">
  <TableStoryHarness content={doc(INTRO, PLAIN_TABLE, OUTRO)} surface="reply" />
</Story>

<Story name="Read, wide in a reply">
  <TableStoryHarness content={doc(WIDE_TABLE)} surface="reply" />
</Story>

<Story name="Read, light mode" parameters={LIGHT}>
  <TableStoryHarness content={doc(INTRO, PLAIN_TABLE, MERGED_TABLE, WIDE_TABLE, RICH_TABLE)} />
  <TableStoryHarness content={doc(PLAIN_TABLE, WIDE_TABLE)} surface="reply" />
</Story>

<Story name="Read, dark mode" parameters={DARK}>
  <TableStoryHarness content={doc(INTRO, PLAIN_TABLE, MERGED_TABLE, WIDE_TABLE, RICH_TABLE)} />
  <TableStoryHarness content={doc(PLAIN_TABLE, WIDE_TABLE)} surface="reply" />
</Story>

<Story name="Editor, caret in a cell">
  <TableEditorStoryHarness content={doc(INTRO, PLAIN_TABLE, OUTRO)} prepare={placeCaret(1, 1)} />
</Story>

<Story name="Editor, 2×2 cell selection" exportName="EditorTwoByTwoCellSelection">
  <TableEditorStoryHarness
    content={doc(INTRO, PLAIN_TABLE, OUTRO)}
    prepare={selectCells([1, 0], [2, 1])}
  />
</Story>

<Story name="Editor, merged cell selected">
  <TableEditorStoryHarness content={doc(INTRO, MERGED_TABLE)} prepare={placeCaret(1, 1)} />
</Story>

<Story name="Editor, at the column limit">
  <TableEditorStoryHarness content={doc(INTRO, LIMIT_TABLE)} prepare={placeCaret(1, 0)} />
</Story>

<Story name="Editor, edge strips on hover">
  <TableEditorStoryHarness content={doc(INTRO, PLAIN_TABLE, OUTRO)} prepare={hoverTable} />
</Story>

<Story name="Editor, wide table">
  <TableEditorStoryHarness content={doc(INTRO, WIDE_TABLE)} prepare={placeCaret(2, 3)} />
</Story>

<Story name="Editor, reply composer">
  <TableEditorStoryHarness
    content={doc(INTRO, PLAIN_TABLE)}
    type="comments"
    prepare={placeCaret(1, 1)}
  />
</Story>

<Story name="Editor, phone width">
  <TableEditorStoryHarness
    content={doc(INTRO, PLAIN_TABLE)}
    width={375}
    prepare={placeCaret(1, 1)}
  />
</Story>

<Story name="Editor, light mode" parameters={LIGHT}>
  <TableEditorStoryHarness content={doc(INTRO, PLAIN_TABLE, OUTRO)} prepare={placeCaret(1, 1)} />
</Story>

<Story name="Bar, caret in a cell"> {@render bar(barStatus({}))} </Story>

<Story name="Bar, cells can merge"> {@render bar(barStatus({ canMerge: true }))} </Story>

<Story name="Bar, merged cell can split"> {@render bar(barStatus({ canSplit: true }))} </Story>

<Story name="Bar, no header row"> {@render bar(barStatus({ headerRow: false }))} </Story>

<Story name="Bar, at the size limit"> {@render bar(barStatus({ canGrow: false }))} </Story>

<Story name="Bar, light mode" parameters={LIGHT}>
  {@render bar(barStatus({ canMerge: true }))}
</Story>
