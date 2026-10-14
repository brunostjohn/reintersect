<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import MessageMenuPlayground from "./MessageMenuPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Corrections/Message menu",
    component: MessageMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const openMenu = async (canvasElement: HTMLElement, messageId: string) => {
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(`[data-chat-message="${messageId}"]`);

      expect(found?.querySelector("[data-chat-actions]")).not.toBeNull();

      return found;
    });
    const area = row?.querySelector<HTMLElement>(".group\\/chat-row");

    if (!area) return;

    const { left, top } = area.getBoundingClientRect();

    await fireEvent.contextMenu(area, { clientX: left + 48, clientY: top + 12 });
  };

  const openFiled = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement, "theo-follow");
    const remove = await overlays(canvasElement).findByText("Remove from conversation");
    await waitFor(() => expect(remove).toBeVisible());
  };

  const openUnfiled = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement, "kai-lunch");
    const start = await overlays(canvasElement).findByText("Start a conversation");
    await waitFor(() => expect(start).toBeVisible());
  };

  const searchMoveTo = async ({ canvasElement }: PlayContext) => {
    const surface = overlays(canvasElement);

    await openMenu(canvasElement, "theo-follow");
    await userEvent.click(await surface.findByText("Move to…"));
    await userEvent.type(await surface.findByPlaceholderText("Find a conversation…"), "sso");
    const match = await surface.findByText("SSO doc for Hexclave");
    await waitFor(() => expect(match).toBeVisible());
  };

  const moveToNew = async ({ canvasElement }: PlayContext) => {
    const surface = overlays(canvasElement);

    await openMenu(canvasElement, "theo-follow");
    await userEvent.click(await surface.findByText("Move to…"));
    await userEvent.click(await surface.findByRole("option", { name: "New conversation" }));
    await waitFor(() => expect(surface.getByText("Moved to a new conversation")).toBeVisible());
  };
</script>

<Story
  name="Filed message, dark"
  args={{ scenario: "conversation", theme: "dark" }}
  play={openFiled}
/>

<Story
  name="Filed message, light"
  args={{ scenario: "conversation", theme: "light" }}
  play={openFiled}
/>

<Story
  name="Filed message, phone"
  args={{ scenario: "conversation", theme: "dark" }}
  globals={PHONE}
  play={openFiled}
/>

<Story
  name="Unfiled message, dark"
  args={{ scenario: "unfiled", theme: "dark" }}
  play={openUnfiled}
/>

<Story
  name="Unfiled message, light"
  args={{ scenario: "unfiled", theme: "light" }}
  play={openUnfiled}
/>

<Story
  name="Unfiled message, phone"
  args={{ scenario: "unfiled", theme: "dark" }}
  globals={PHONE}
  play={openUnfiled}
/>

<Story
  name="Move to with search, dark"
  args={{ scenario: "conversation", theme: "dark" }}
  play={searchMoveTo}
/>

<Story
  name="Move to with search, light"
  args={{ scenario: "conversation", theme: "light" }}
  play={searchMoveTo}
/>

<Story
  name="Move to with search, phone"
  args={{ scenario: "conversation", theme: "dark" }}
  globals={PHONE}
  play={searchMoveTo}
/>

<Story
  name="Moved to a new conversation"
  args={{ scenario: "conversation", theme: "dark" }}
  play={moveToNew}
/>

<Story
  name="Undo toast, dark"
  args={{ scenario: "conversation", theme: "dark", unfileOnMount: "theo-follow" }}
/>

<Story
  name="Undo toast, light"
  args={{ scenario: "conversation", theme: "light", unfileOnMount: "theo-follow" }}
/>

<Story
  name="Undo toast, phone"
  args={{ scenario: "conversation", theme: "dark", unfileOnMount: "theo-follow" }}
  globals={PHONE}
/>
