<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    actions,
    block,
    divider,
    footer,
    header,
    line,
    node,
    section,
    stack,
    text,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Primitives/Flow",
    component: BlockUiStoryHarness,
  });

  const ROLES = block(
    "Every spacing role in one block",
    header({ title: [text("Spacing roles")] }),
    line("Flow: the header sits one flow gap above the first body child."),
    node("uiMetaList", undefined, [
      node("uiMetaItem", undefined, [text("Tight: meta under its text")]),
    ]),
    line("Flow: plain siblings sit one flow gap apart."),
    divider(),
    line("Flow: a divider gets a flow gap on each side."),
    stack(line("Group: a stack is a group."), line("Inside it, flow again.")),
    section({ title: "Group: sections" }, line("Sections sit a group gap from their neighbours.")),
    actions("Group: the action zone"),
    footer(line("The footer sits under its own rule.")),
  );

  const EMPTY = block("A block with nothing but a summary line", line("Only one line, no gaps."));
</script>

<Story name="Spacing roles" args={{ tree: ROLES }} />
<Story name="Spacing roles, dark" args={{ tree: ROLES, theme: "dark" }} />
<Story name="Spacing roles, narrow" args={{ tree: ROLES, width: "narrow" }} />
<Story name="Single child" args={{ tree: EMPTY }} />
