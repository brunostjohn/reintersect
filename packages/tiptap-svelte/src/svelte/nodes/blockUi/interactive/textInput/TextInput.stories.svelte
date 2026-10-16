<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import { FORM, TEXT_INPUTS } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/TextInput",
    component: BlockUiInteractiveStoryHarness,
  });

  const submitEmpty = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Save deadline" }));
    await expect(await canvas.findByText("Fill in this field.")).toBeVisible();
  };
</script>

<Story name="Interactive" args={{ tree: TEXT_INPUTS }} />
<Story name="Cannot act" args={{ tree: TEXT_INPUTS, mode: "cannot-act" }} />
<Story name="Static hides inputs" args={{ tree: TEXT_INPUTS, mode: "static" }} />
<Story name="Narrow" args={{ tree: TEXT_INPUTS, width: "narrow" }} />
<Story name="Required text missing" args={{ tree: FORM }} play={submitEmpty} />
