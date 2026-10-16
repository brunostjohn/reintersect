<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import { DATE_PICKERS, FORM } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/DateTimePicker",
    component: BlockUiInteractiveStoryHarness,
  });

  const openCalendar = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Pick a date" }));
  };

  const submitEmpty = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Save deadline" }));
    await expect(await canvas.findByText("Pick a date.")).toBeVisible();
  };
</script>

<Story name="Interactive" args={{ tree: DATE_PICKERS }} />
<Story name="Date calendar open" args={{ tree: DATE_PICKERS }} play={openCalendar} />
<Story name="Cannot act" args={{ tree: DATE_PICKERS, mode: "cannot-act" }} />
<Story name="Static hides pickers" args={{ tree: DATE_PICKERS, mode: "static" }} />
<Story name="Narrow" args={{ tree: DATE_PICKERS, width: "narrow" }} />
<Story name="Static row" args={{ tree: DATE_PICKERS, live: false }} play={upgradeKeepsGeometry} />
<Story name="Required date missing" args={{ tree: FORM }} play={submitEmpty} />
