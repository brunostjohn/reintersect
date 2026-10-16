<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, columns, line, stack } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Layout/Stack",
    component: BlockUiStoryHarness,
  });

  const GROUPS = block(
    "Stacks read as groups",
    line("Deploy finished in 4m 12s."),
    stack(line("3 functions, 214 static files"), line("Cache hit rate 92%", { muted: true })),
    stack(line("Promoted to 25% of traffic"), line("Error rate held at 0.2%", { muted: true })),
    line("Next check in 30 minutes."),
  );

  const IN_COLUMNS = block(
    "Stacks inside columns",
    columns(
      [stack(line("Region"), line("iad1", { muted: true }))],
      [stack(line("Runtime"), line("Node.js 24", { muted: true }))],
    ),
  );
</script>

<Story name="Groups" args={{ tree: GROUPS }} />
<Story name="Groups, dark" args={{ tree: GROUPS, theme: "dark" }} />
<Story name="Groups, narrow" args={{ tree: GROUPS, width: "narrow" }} />
<Story name="Inside columns" args={{ tree: IN_COLUMNS }} />
