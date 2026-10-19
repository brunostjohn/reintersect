<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import ActionInstructionsPlayground from "./ActionInstructionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Action instructions",
    component: ActionInstructionsPlayground,
    parameters: { layout: "centered" },
  });
</script>

<Story asChild name="Collapsed">
  <DecisionStoryProvider state="unavailable"
    ><ActionInstructionsPlayground /></DecisionStoryProvider
  >
</Story>

<Story
  asChild
  name="Instructions stay visible"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const disclosure = canvas.getByText("Optional instructions", { exact: true });

    await userEvent.click(disclosure);
    const editor = canvas.getByLabelText("Optional instructions");

    await userEvent.type(editor, "Keep the existing deadline.");
    await expect(editor).toBeVisible();
    await expect(disclosure).not.toBeInTheDocument();
    await expect(editor).toHaveTextContent("Keep the existing deadline.");
  }}
>
  <DecisionStoryProvider state="unavailable"
    ><ActionInstructionsPlayground /></DecisionStoryProvider
  >
</Story>

<Story asChild name="Previous instructions expanded">
  <DecisionStoryProvider state="unavailable"
    ><ActionInstructionsPlayground populated /></DecisionStoryProvider
  >
</Story>
