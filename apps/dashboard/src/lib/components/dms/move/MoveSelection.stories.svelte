<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Selecting messages",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const messageOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${id}"]`);

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-row="${id}"]`);

  const menuItem = (label: string) =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((item) =>
      item.textContent?.includes(label),
    );

  const startSelecting = async ({ canvasElement }: PlayContext) => {
    const message = await waitFor(() => {
      const row = messageOf(canvasElement, "dm-x-confirm");
      if (row === null) throw new Error("No message yet");

      return row;
    }, SETTLE);
    const { left, top } = message.getBoundingClientRect();

    await fireEvent.contextMenu(message, { clientX: left + 80, clientY: top + 12 });

    const move = await waitFor(() => {
      const item = menuItem("Move to a circle");
      if (item === undefined) throw new Error("No move item yet");

      return item;
    }, SETTLE);

    await userEvent.click(move);
    await waitFor(
      () => expect(canvasElement.querySelector("[data-dm-move-bar]")).not.toBeNull(),
      SETTLE,
    );
  };

  const selectsARange = async (context: PlayContext) => {
    await startSelecting(context);

    const end = rowOf(context.canvasElement, "dm-x-catering");
    if (end === null) return;

    await userEvent.click(end);
    await waitFor(
      () => expect(context.canvasElement.querySelectorAll("[data-chat-selected]")).toHaveLength(3),
      SETTLE,
    );
  };

  const opensTheDialog = async (context: PlayContext) => {
    await selectsARange(context);

    const move = context.canvasElement.querySelector<HTMLElement>(
      "[data-dm-move-bar] button:last-of-type",
    );
    if (move === null) return;

    await userEvent.click(move);
    await waitFor(
      () => expect(document.querySelector("[data-dm-move-dialog]")).not.toBeNull(),
      SETTLE,
    );
  };
</script>

<Story
  name="Selection bar in the DM list, dark"
  args={{ extras: "promises", theme: "dark" }}
  play={startSelecting}
/>

<Story
  name="Selection bar in the DM list, light"
  args={{ extras: "promises", theme: "light" }}
  play={startSelecting}
/>

<Story
  name="A range of messages"
  args={{ extras: "followUps", theme: "dark" }}
  play={selectsARange}
/>

<Story
  name="Send for approval from the selection"
  args={{ extras: "followUps", theme: "dark" }}
  play={opensTheDialog}
/>
