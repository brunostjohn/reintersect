<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ConversationMenuPlayground from "./ConversationMenuPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Corrections/Conversation menu",
    component: ConversationMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const openMenu = async (canvasElement: HTMLElement) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Conversation actions" }),
    );
  };

  const showMenu = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);
    await waitFor(() => expect(overlays(canvasElement).getByText("Merge into…")).toBeVisible());
  };

  const renameInline = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);
    await userEvent.click(await overlays(canvasElement).findByText("Rename"));
    const title = await within(canvasElement).findByRole("textbox", {
      name: "Conversation title",
    });
    await waitFor(() => expect(title).toBeVisible());
  };

  const showMergePicker = async ({ canvasElement }: PlayContext) => {
    const surface = overlays(canvasElement);

    await openMenu(canvasElement);
    await userEvent.click(await surface.findByText("Merge into…"));
    const search = await surface.findByPlaceholderText("Find a conversation…");
    await waitFor(() => expect(search).toBeVisible());
  };

  const mergeWithUndo = async ({ canvasElement }: PlayContext) => {
    const surface = overlays(canvasElement);

    await openMenu(canvasElement);
    await userEvent.click(await surface.findByText("Merge into…"));
    await userEvent.click(await surface.findByRole("option", { name: "SSO doc for Hexclave" }));
    await waitFor(() =>
      expect(surface.getByText("Merged into SSO doc for Hexclave")).toBeVisible(),
    );
  };

  const showStatuses =
    (option: string) =>
    async ({ canvasElement }: PlayContext) => {
      const document = canvasElement.ownerDocument;

      await openMenu(canvasElement);
      await userEvent.click(await overlays(canvasElement).findByText("Set status"));
      await waitFor(() =>
        expect(document.querySelector(`[data-status-option="${option}"]`)).not.toBeNull(),
      );
    };
</script>

<Story name="Pane header, dark" args={{ card: "doing", theme: "dark" }} />

<Story name="Pane header, light" args={{ card: "doing", theme: "light" }} />

<Story
  name="Pane header, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Menu open, dark" args={{ card: "doing", theme: "dark" }} play={showMenu} />

<Story name="Menu open, light" args={{ card: "doing", theme: "light" }} play={showMenu} />

<Story
  name="Menu open, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark" }}
  globals={PHONE}
  play={showMenu}
/>

<Story name="Rename inline, dark" args={{ card: "doing", theme: "dark" }} play={renameInline} />

<Story name="Rename inline, light" args={{ card: "doing", theme: "light" }} play={renameInline} />

<Story
  name="Rename inline, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark" }}
  globals={PHONE}
  play={renameInline}
/>

<Story name="Merge picker, dark" args={{ card: "doing", theme: "dark" }} play={showMergePicker} />

<Story name="Merge picker, light" args={{ card: "doing", theme: "light" }} play={showMergePicker} />

<Story
  name="Merge picker, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark" }}
  globals={PHONE}
  play={showMergePicker}
/>

<Story
  name="Merge picker, server answers late, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark", pickerServerDelayMs: 40 }}
  globals={PHONE}
  play={showMergePicker}
/>

<Story
  name="Merged, undo toast, dark"
  args={{ card: "doing", theme: "dark" }}
  play={mergeWithUndo}
/>

<Story
  name="Merged, undo toast, light"
  args={{ card: "doing", theme: "light" }}
  play={mergeWithUndo}
/>

<Story
  name="Set status, dark"
  args={{ card: "doing", theme: "dark" }}
  play={showStatuses("status-review")}
/>

<Story
  name="Set status, light"
  args={{ card: "doing", theme: "light" }}
  play={showStatuses("status-review")}
/>

<Story
  name="Set status, phone"
  args={{ card: "doing", placement: "drawer", theme: "dark" }}
  globals={PHONE}
  play={showStatuses("status-review")}
/>

<Story
  name="Set status, long custom status, dark"
  args={{ card: "longStatus", theme: "dark" }}
  play={showStatuses("status-procurement")}
/>

<Story
  name="Set status, long custom status, light"
  args={{ card: "longStatus", theme: "light" }}
  play={showStatuses("status-procurement")}
/>

<Story
  name="Set status with a Decision, dark"
  args={{ card: "decided", theme: "dark" }}
  play={showStatuses("decided")}
/>
