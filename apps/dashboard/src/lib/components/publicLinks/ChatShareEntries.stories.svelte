<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ChatShareEntriesPlayground from "./ChatShareEntriesPlayground.svelte";

  const body = () => within(document.body);

  const openMenu = async () =>
    userEvent.click(
      await body().findByRole("button", { name: m.common_a11y_conversation_actions() }),
    );

  const { Story } = defineMeta({
    title: "Dashboard/Public links/Chat share entries",
    component: ChatShareEntriesPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Shared message and conversation"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByTestId("public-link-chip").length).toBe(3);
  }}
/>

<Story name="Whole conversation shared" args={{ shape: "whole" }} />

<Story
  name="Post link made before chat, marker only"
  args={{ earlierPostLink: true }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      within(canvas.getByTestId("story-conversation-row")).getByTestId("public-link-chip"),
    ).toBeTruthy();
    await expect(
      within(canvas.getByTestId("story-pane-header")).queryByTestId("public-link-chip"),
    ).toBeNull();
  }}
/>

<Story
  name="Nothing shared"
  args={{ status: "empty" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("public-link-chip")).toBeNull();
  }}
/>

<Story name="Loading" args={{ status: "loading" }} />

<Story name="Error" args={{ status: "error" }} />

<Story
  name="Menu, both share entries"
  args={{ status: "empty" }}
  play={async () => {
    await openMenu();
    await expect(await body().findByTestId("share-message-publicly")).toBeTruthy();
    await expect(await body().findByTestId("share-conversation-publicly")).toBeTruthy();
  }}
/>

<Story
  name="Menu, links turned off"
  args={{ status: "empty", linksAllowed: false }}
  play={async () => {
    await openMenu();
    await expect(body().queryByTestId("share-message-publicly")).toBeNull();
  }}
/>

<Story
  name="Message dialog from the menu"
  args={{ status: "empty" }}
  play={async () => {
    await openMenu();
    await userEvent.click(await body().findByTestId("share-message-publicly"));
    await expect(
      await body().findByRole("heading", { name: m.public_links_dialog_title_message() }),
    ).toBeTruthy();
  }}
/>

<Story
  name="Conversation dialog from the menu"
  args={{ status: "empty" }}
  play={async () => {
    await openMenu();
    await userEvent.click(await body().findByTestId("share-conversation-publicly"));
    await expect(await body().findByTestId("public-link-shape")).toBeTruthy();
  }}
/>
