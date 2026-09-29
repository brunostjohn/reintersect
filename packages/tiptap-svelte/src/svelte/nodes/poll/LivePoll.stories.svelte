<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import LivePollStoryHarness from "./LivePollStoryHarness.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Poll/Author", component: LivePollStoryHarness });
  const settings = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Poll settings" }));
  };
  const rejectResponse = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: /Friday afternoon/ }));
    await expect(await canvas.findByRole("alert")).toBeVisible();
    await expect(canvas.getByRole("radio", { name: /Friday afternoon/ })).not.toBeChecked();
  };
</script>

<Story name="Manage deadline and close" args={{ scenario: "management" }} play={settings} />
<Story name="Edit before first response" args={{ scenario: "editable" }} />
<Story name="Locked after first response" args={{ scenario: "locked" }} />
<Story name="Draft conflicts with first response" args={{ scenario: "conflict" }} />
<Story name="Expired deadline" args={{ scenario: "expired" }} play={settings} />
<Story name="Closed and ready to reopen" args={{ scenario: "closed" }} play={settings} />
<Story name="Response rejected" args={{ scenario: "rejected" }} play={rejectResponse} />
