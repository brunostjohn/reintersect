<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import DateTimePickerStoryHarness from "./DateTimePickerStoryHarness.svelte";

  const { Story } = defineMeta({ title: "DateTimePicker", component: DateTimePickerStoryHarness });
  const open = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    await expect(await within(document.body).findByRole("grid")).toBeVisible();
  };
</script>

<Story name="Empty" />
<Story name="With value" args={{ initial: Date.now() + 2 * 86_400_000 }} />
<Story name="Calendar open" args={{ initial: Date.now() + 2 * 86_400_000 }} play={open} />
<Story name="Disabled" args={{ initial: Date.now() + 86_400_000, disabled: true }} />
