<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    divider,
    footer,
    header,
    line,
    stack,
    text,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/Divider",
    component: BlockUiStoryHarness,
  });

  const BETWEEN = block(
    "Release checklist split by a divider",
    header({ title: [text("Release checklist")] }),
    line("Changelog drafted and reviewed."),
    divider(),
    line("Waiting on the migration dry run.", { muted: true }),
  );

  const STRAY = block(
    "Dividers at the edges and in pairs are dropped",
    divider(),
    line("A rule never opens a block."),
    divider(),
    divider(),
    line("Two rules in a row collapse into one."),
    stack(divider(), line("A rule never opens or closes a stack."), divider()),
    divider(),
    footer(line("The footer rule is never doubled.")),
  );
</script>

<Story name="Between groups" args={{ tree: BETWEEN }} />
<Story name="Between groups, dark" args={{ tree: BETWEEN, theme: "dark" }} />
<Story name="Stray dividers are dropped" args={{ tree: STRAY }} />
