<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import {
    FORM,
    FORM_WITH_ROOT_ZONE,
  } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Form",
    component: BlockUiInteractiveStoryHarness,
  });

  const SERVER_ERRORS = { reason: "Give a reason customers will understand." };

  const submitEmpty = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Save deadline" }));
    await expect(await canvas.findByText("Fill in this field.")).toBeVisible();
  };

  const submitReason = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByRole("textbox", { name: "Reason" }), "Waiting on legal");
    await userEvent.click(canvas.getByRole("button", { name: "Save deadline" }));
  };
</script>

<Story name="Interactive" args={{ tree: FORM }} />
<Story name="Root zone takes the primary" args={{ tree: FORM_WITH_ROOT_ZONE }} />
<Story name="Required fields missing" args={{ tree: FORM }} play={submitEmpty} />
<Story
  name="Field errors from the app"
  args={{ tree: FORM, dispatch: "fieldErrors", fieldErrors: SERVER_ERRORS }}
  play={submitReason}
/>
<Story name="Cannot act" args={{ tree: FORM, mode: "cannot-act" }} />
<Story name="Static hides forms" args={{ tree: FORM, mode: "static" }} />
<Story name="Narrow" args={{ tree: FORM, width: "narrow" }} />
