<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConversationMenuPlayground from "$lib/components/circleChat/corrections/ConversationMenuPlayground.svelte";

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
