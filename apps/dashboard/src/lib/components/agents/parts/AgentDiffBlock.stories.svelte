<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentDiffBlock from "./AgentDiffBlock.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Diff block",
    parameters: { layout: "fullscreen" },
  });

  interface DiffFixture {
    title: string;
    note: string;
    path: string;
    patch: string;
    additions: number;
    deletions: number;
  }

  const unifiedPatch = (path: string, body: ReadonlyArray<string>) => {
    const deletions = body.filter((line) => !line.startsWith("+")).length;
    const additions = body.filter((line) => !line.startsWith("-")).length;

    return [
      `diff --git a/${path} b/${path}`,
      `--- a/${path}`,
      `+++ b/${path}`,
      `@@ -1,${deletions} +1,${additions} @@`,
      ...body,
    ].join("\n");
  };

  const createdPatch = (path: string, lines: ReadonlyArray<string>) =>
    [
      `diff --git a/${path} b/${path}`,
      "new file mode 100644",
      "--- /dev/null",
      `+++ b/${path}`,
      `@@ -0,0 +1,${lines.length} @@`,
      ...lines.map((line) => `+${line}`),
    ].join("\n");

  const countLines = (patch: string, marker: "+" | "-") =>
    patch.split("\n").filter((line) => line.startsWith(marker) && line[1] !== marker).length;

  const fixture = ({ title, note, path, patch }: Omit<DiffFixture, "additions" | "deletions">) => ({
    title,
    note,
    path,
    patch,
    additions: countLines(patch, "+"),
    deletions: countLines(patch, "-"),
  });

  const SHORT_PATCH = unifiedPatch("src/lib/agents/session.ts", [
    " export const openSession = (id: string) => {",
    "-  const timeout = 10_000;",
    "+  const timeout = 30_000;",
    "+  const retries = 2;",
    "   return connect(id, { timeout });",
    " };",
  ]);

  const LONG_VALUE = "a deliberately long inline value that runs past the viewer width ".repeat(3);

  const TALL_ROW_COUNT = 76;

  const tallRow = (index: number) => {
    if (index % 8 === 3) return `-  const legacy${index} = resolveLegacy(${index});`;
    if (index % 8 === 4) return `+  const resolved${index} = resolve(${index}, { strict: true });`;
    if (index % 8 === 6) return `+  const note${index} = "${LONG_VALUE}";`;

    return `   const stable${index} = read(${index});`;
  };

  const TALL_EDIT_PATCH = unifiedPatch(
    "src/lib/server/router.ts",
    Array.from({ length: TALL_ROW_COUNT }, (_, index) => tallRow(index)),
  );

  const TALL_CREATE_LINE_COUNT = 64;

  const TALL_CREATE_PATCH = createdPatch(
    "src/lib/server/routerTable.ts",
    Array.from(
      { length: TALL_CREATE_LINE_COUNT },
      (_, index) => `  ["route-${index}", handleRoute${index}],`,
    ),
  );

  const MULTI_HUNK_PATH = "src/lib/server/routes.ts";

  const MULTI_HUNK_ROW_COUNT = 26;

  const MULTI_HUNK_STARTS = [1, 90, 180];

  const multiHunk = (start: number) => [
    `@@ -${start},${MULTI_HUNK_ROW_COUNT} +${start},${MULTI_HUNK_ROW_COUNT} @@`,
    ...Array.from({ length: MULTI_HUNK_ROW_COUNT }, (_, index) => tallRow(start + index)),
  ];

  const MULTI_HUNK_PATCH = [
    `diff --git a/${MULTI_HUNK_PATH} b/${MULTI_HUNK_PATH}`,
    `--- a/${MULTI_HUNK_PATH}`,
    `+++ b/${MULTI_HUNK_PATH}`,
    ...MULTI_HUNK_STARTS.flatMap((start) => multiHunk(start)),
  ].join("\n");

  const SHORT = fixture({
    title: "Edited file, short patch",
    note: "Under the cap, so the viewer keeps its natural height and never scrolls vertically.",
    path: "src/lib/agents/session.ts",
    patch: SHORT_PATCH,
  });

  const TALL_EDIT = fixture({
    title: "Edited file, long patch",
    note: `${TALL_ROW_COUNT} rows and lines wider than the block, so both axes scroll inside one element.`,
    path: "src/lib/server/router.ts",
    patch: TALL_EDIT_PATCH,
  });

  const MULTI_HUNK = fixture({
    title: "Edited file, three hunks",
    note: "Separators between hunks, and the vertical scrollbar sits in the same frame as the horizontal one.",
    path: MULTI_HUNK_PATH,
    patch: MULTI_HUNK_PATCH,
  });

  const TALL_CREATE = fixture({
    title: "Created file, long patch",
    note: "A new file takes the same cap as an edit, and the copy button stays above the viewer.",
    path: "src/lib/server/routerTable.ts",
    patch: TALL_CREATE_PATCH,
  });
</script>

{#snippet card(entry: DiffFixture)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.title}</h2>
    <p class="text-muted-foreground mt-1 text-xs leading-5">{entry.note}</p>
    <AgentDiffBlock
      patch={entry.patch}
      path={entry.path}
      additions={entry.additions}
      deletions={entry.deletions}
    />
  </section>
{/snippet}

<Story name="Short diff">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-6 text-base font-medium">Diff block</h1>
      {@render card(SHORT)}
    </div>
  </main>
</Story>

<Story name="Tall diffs">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-6 text-base font-medium">Diffs past the cap</h1>
      {@render card(TALL_EDIT)}
      {@render card(MULTI_HUNK)}
      {@render card(TALL_CREATE)}
    </div>
  </main>
</Story>
