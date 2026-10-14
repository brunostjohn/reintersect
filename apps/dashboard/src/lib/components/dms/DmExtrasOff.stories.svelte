<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor } from "storybook/test";
  import DmChatPlayground from "./DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Extras with the flag off",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const EXTRAS_ITEMS = ["Remind me", "Cancel reminder", "Move to a circle"];

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const messageOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${id}"]`);

  const menuItems = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
      (item) => item.textContent ?? "",
    );

  const openMenuOn = async (canvasElement: HTMLElement, id: string) => {
    const message = await waitFor(() => {
      const row = messageOf(canvasElement, id);
      if (row === null) throw new Error("No message yet");

      return row;
    }, SETTLE);
    const { left, top } = message.getBoundingClientRect();

    await fireEvent.contextMenu(message, { clientX: left + 80, clientY: top + 12 });
    await waitFor(() => expect(menuItems().length).toBeGreaterThan(0), SETTLE);
  };

  const menuHasNoExtras = async ({ canvasElement }: PlayContext) => {
    await openMenuOn(canvasElement, "dm-x-budget");

    const text = menuItems().join("|");

    for (const label of EXTRAS_ITEMS) expect(text).not.toContain(label);
  };

  const menuHasTheExtras = async ({ canvasElement }: PlayContext) => {
    await openMenuOn(canvasElement, "dm-x-budget");

    const text = menuItems().join("|");

    expect(text).toContain("Remind me if no reply");
    expect(text).toContain("Move to a circle");
  };

  const showsNoExtras = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector('[data-move-request-state="unanswerable"]'),
        ).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-chat-promise]")).toBeNull();
    expect(canvasElement.querySelector("[data-chat-follow-up]")).toBeNull();
    expect(canvasElement.querySelector("[data-dm-agreed]")).toBeNull();
    expect(canvasElement.querySelector('[data-chat-call="move-incoming"] button')).toBeNull();
    expect(canvasElement.querySelector("[data-chat-move-link] a")).not.toBeNull();
  };

  const showsEveryExtra = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(canvasElement.querySelector('[data-move-request-state="needsYou"]')).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll("[data-chat-promise]")).toHaveLength(4);
    expect(canvasElement.querySelectorAll("[data-chat-follow-up]")).toHaveLength(2);
    expect(canvasElement.querySelector("[data-dm-agreed]")).not.toBeNull();
  };
</script>

<Story
  name="Flag off, dark"
  args={{ extras: "everything", extrasFlag: false, theme: "dark" }}
  play={showsNoExtras}
/>

<Story name="Flag off, light" args={{ extras: "everything", extrasFlag: false, theme: "light" }} />

<Story
  name="Flag off, phone"
  args={{ extras: "everything", extrasFlag: false, theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Flag off, the message menu has no extras"
  args={{ extras: "everything", extrasFlag: false, theme: "dark" }}
  play={menuHasNoExtras}
/>

<Story
  name="Flag on, the same thread for comparison"
  args={{ extras: "everything", extrasFlag: true, theme: "dark" }}
  play={showsEveryExtra}
/>

<Story
  name="Flag on, the message menu has the extras"
  args={{ extras: "everything", extrasFlag: true, theme: "dark" }}
  play={menuHasTheExtras}
/>
