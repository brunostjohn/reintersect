<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConversationMenuPlayground from "$lib/components/circleChat/corrections/ConversationMenuPlayground.svelte";
  import PaneHeaderWaitsPlayground from "./PaneHeaderWaitsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane title",
    component: ConversationMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const editTitle = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTitle("Rename"));
    const input = await canvas.findByRole("textbox", { name: "Conversation title" });
    await waitFor(() => expect(input).toHaveFocus());
  };

  const renameFailure = async (context: { canvasElement: HTMLElement }) => {
    await editTitle(context);
    const input = within(context.canvasElement).getByRole("textbox", {
      name: "Conversation title",
    });
    await userEvent.clear(input);
    await userEvent.type(input, "Corrected title{Enter}");
    await waitFor(() =>
      expect(
        within(context.canvasElement.ownerDocument.body).getByText(
          m.circle_chat_machine_rename_failed(),
        ),
      ).toBeVisible(),
    );
  };

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const leadWaitWithRow = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-external-wait-chip]")).toHaveLength(2),
    );
    await expect(canvasElement.querySelector("[data-pane-external-waits]")).not.toBeNull();
  };

  const answeredHistory = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.circle_chat_pane_history_open() }),
    );
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getByText(
          m.circle_chat_status_waiting_on({ name: "Sam Lee" }),
        ),
      ).toBeVisible(),
    );
  };

  const openOutsidePeople = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /people in this conversation/i }),
    );
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getAllByText(m.people_card_external()).length,
      ).toBeGreaterThan(0),
    );
  };
</script>

<Story name="Heading, dark" args={{ theme: "dark" }} />
<Story name="Heading, light" args={{ theme: "light" }} />
<Story name="Editing, dark" args={{ theme: "dark" }} play={editTitle} />
<Story name="Editing, light" args={{ theme: "light" }} play={editTitle} />
<Story
  name="Editing, phone"
  args={{ theme: "light", placement: "drawer" }}
  globals={PHONE}
  play={editTitle}
/>

<Story name="Loading" args={{ loading: true, theme: "light" }} />

<Story name="Read only" args={{ readOnly: true, theme: "light" }} />

<Story name="Empty title" args={{ title: "", theme: "light" }} />

<Story
  name="Long title, phone"
  args={{ title: "Review the launch plan with the product and engineering teams before the next customer onboarding session", placement: "drawer", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Rename failed" args={{ renameFails: true, theme: "light" }} play={renameFailure} />

<Story asChild name="Waiting only on outside people, dark" play={leadWaitWithRow}>
  <PaneHeaderWaitsPlayground theme="dark" />
</Story>

<Story asChild name="Waiting only on outside people, light" play={leadWaitWithRow}>
  <PaneHeaderWaitsPlayground theme="light" />
</Story>

<Story asChild name="Waiting on a member and outside people, dark">
  <PaneHeaderWaitsPlayground scenario="withMember" theme="dark" />
</Story>

<Story
  asChild
  name="History keeps the outside name after they answered, dark"
  play={answeredHistory}
>
  <PaneHeaderWaitsPlayground scenario="answered" theme="dark" />
</Story>

<Story
  asChild
  name="History keeps the outside name after they answered, light"
  play={answeredHistory}
>
  <PaneHeaderWaitsPlayground scenario="answered" theme="light" />
</Story>

<Story asChild name="People with outside people, dark" play={openOutsidePeople}>
  <PaneHeaderWaitsPlayground theme="dark" />
</Story>

<Story asChild name="People with outside people, light" play={openOutsidePeople}>
  <PaneHeaderWaitsPlayground theme="light" />
</Story>
