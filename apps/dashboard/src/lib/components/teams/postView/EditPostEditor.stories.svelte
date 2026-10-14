<script module lang="ts">
  import type { Editor } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import EditReintersectStoryFrame from "./EditReintersectStoryFrame.svelte";
  import PollEditStoryFrame from "./PollEditStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Edit post polls",
    component: PollEditStoryFrame,
    args: { kind: "post" },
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
      m.circles_edit_post_failed(),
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

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const SETTLE = { timeout: 10_000 };

  const MENTION_MENU = '[data-testid="mention-suggestion-list"]';

  const REINTERSECT = '[data-mention-type="reintersect"]';

  const offered = (selector: string) =>
    document.querySelector<HTMLElement>(`${MENTION_MENU} ${selector}`);

  const typeAtEnd = async ({ canvasElement }: PlayContext, text: string) => {
    const editor = await waitFor(() => {
      const editors = canvasElement.querySelectorAll<HTMLElement & { editor?: Editor }>(
        '[contenteditable="true"]',
      );
      const body = editors.item(editors.length - 1)?.editor;

      if (!body) throw new Error("The post editor did not mount");

      return body;
    }, SETTLE);

    editor.commands.focus("end");
    await userEvent.keyboard(text);
  };

  const pinsReintersect = async (context: PlayContext) => {
    await typeAtEnd(context, " @rein");
    await waitFor(async () => {
      const first = offered("[data-mention-type]");

      await expect(first).toHaveAttribute("data-mention-type", "reintersect");
      await expect(first).toHaveTextContent(m.mentions_reintersect_subtitle());
    }, SETTLE);
  };

  const convertsTypedMention = async (context: PlayContext) => {
    await typeAtEnd(context, " @reintersect ");
    await waitFor(async () => {
      await expect(
        context.canvasElement.querySelector(`[contenteditable="true"] ${REINTERSECT}`),
      ).toBeVisible();
    }, SETTLE);
  };

  const offersNoReintersect = async (context: PlayContext) => {
    await typeAtEnd(context, " @rein");
    await waitFor(async () => {
      await expect(offered('[data-mention-id="team-reinvention"]')).toBeVisible();
    }, SETTLE);
    await expect(offered(REINTERSECT)).toBeNull();
  };
</script>

<Story name="No polls" args={{ scenario: "empty" }} />
<Story name="Ordinary edit while queries load" args={{ scenario: "loading" }} />
<Story name="Remove answered poll" play={save} />
<Story name="Saving" args={{ scenario: "saving" }} play={saving} />
<Story name="Rejected save keeps draft" args={{ scenario: "error" }} play={rejected} />

<Story name="Editing, Reintersect offered" play={pinsReintersect}>
  <EditReintersectStoryFrame kind="post" />
</Story>

<Story name="Editing, typing reintersect and a space makes the mention" play={convertsTypedMention}>
  <EditReintersectStoryFrame kind="post" />
</Story>

<Story
  name="Editing in a circle connected to Slack, Reintersect not offered"
  play={offersNoReintersect}
>
  <EditReintersectStoryFrame kind="post" connection="slack" />
</Story>
