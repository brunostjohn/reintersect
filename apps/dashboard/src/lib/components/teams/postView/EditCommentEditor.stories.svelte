<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PollEditStoryFrame from "./PollEditStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Edit reply polls",
    component: PollEditStoryFrame,
    args: { kind: "reply" },
  });
  const save = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Save" }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole("alertdialog");
    await waitFor(async () => await expect(dialog).toBeVisible());
  };
  const confirm = async (context: { canvasElement: HTMLElement }) => {
    await save(context);
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole("button", {
        name: "Remove polls and save",
      }),
    );
  };
  const saving = async (context: { canvasElement: HTMLElement }) => {
    await confirm(context);
    await waitFor(
      async () =>
        await expect(
          within(context.canvasElement).getByRole("button", { name: "Save" }),
        ).toBeDisabled(),
    );
  };
  const rejected = async (context: { canvasElement: HTMLElement }) => {
    await confirm(context);
    const toast = await within(context.canvasElement.ownerDocument.body).findByText(
      m.circles_edit_comment_failed(),
      { exact: false },
    );
    await waitFor(async () => {
      await expect(toast).toBeVisible();
      await expect(
        within(context.canvasElement).getByRole("button", { name: "Save" }),
      ).toBeEnabled();
      await expect(
        within(context.canvasElement).getByText("We will confirm the time at standup."),
      ).toBeVisible();
    });
  };
</script>

<Story name="No polls" args={{ scenario: "empty" }} />
<Story name="Ordinary edit while queries load" args={{ scenario: "loading" }} />
<Story name="Remove answered poll" play={save} />
<Story name="Saving" args={{ scenario: "saving" }} play={saving} />
<Story name="Rejected save keeps draft" args={{ scenario: "error" }} play={rejected} />
