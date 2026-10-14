<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor } from "storybook/test";
  import ActivityPlayground from "./ActivityPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/v2/Activity",
    component: ActivityPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 6000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const ESCAPE = { key: "Escape", code: "Escape", keyCode: 27 };

  const pressEscape = () => fireEvent.keyDown(document.activeElement ?? document.body, ESCAPE);

  const settleFrames = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>(`[data-activity-row="${id}"]`);

      expect(row).not.toBeNull();

      return row as HTMLElement;
    }, SETTLE);

  const editorIn = (canvasElement: HTMLElement, live: string) =>
    waitFor(() => {
      const editor = canvasElement.querySelector<HTMLElement>(
        `[data-activity-live="${live}"] [contenteditable="true"]`,
      );

      expect(editor).not.toBeNull();

      return editor as HTMLElement;
    }, SETTLE);

  const mouseEntryFocusesComposer = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await rowOf(canvasElement, "v2-dm-ana"));

    const editor = await editorIn(canvasElement, "dm");

    await waitFor(() => expect(editor.contains(document.activeElement)).toBe(true), SETTLE);
  };

  const keyboardEntryKeepsTheList = async ({ canvasElement }: PlayContext) => {
    const first = await rowOf(canvasElement, "v2-rate-limits");

    first.focus();
    await userEvent.keyboard("j");
    await editorIn(canvasElement, "dm");
    await waitFor(
      () => expect(document.activeElement?.getAttribute("data-activity-row")).toBe("v2-dm-ana"),
      SETTLE,
    );
    await userEvent.keyboard("j");
    await userEvent.keyboard("j");
    await editorIn(canvasElement, "agent");
    await settleFrames();
    expect(document.activeElement?.getAttribute("data-activity-row")).toBe("src-agent-approval");
  };

  const escapePeelsBackToTheList = async ({ canvasElement }: PlayContext) => {
    const editor = await editorIn(canvasElement, "conversation");

    editor.focus();
    await userEvent.keyboard("/");
    await waitFor(() => expect(document.querySelector("[role='menu']")).not.toBeNull(), SETTLE);
    pressEscape();
    await waitFor(() => expect(document.querySelector("[role='menu']")).toBeNull(), SETTLE);
    expect(editor.contains(document.activeElement)).toBe(true);
    pressEscape();
    await waitFor(
      () =>
        expect(document.activeElement?.getAttribute("data-activity-row")).toBe("v2-rate-limits"),
      SETTLE,
    );
  };

  const escapeClearsTheReplyFirst = async ({ canvasElement }: PlayContext) => {
    const editor = await editorIn(canvasElement, "conversation");
    const message = await waitFor(() => {
      const rows = canvasElement.querySelectorAll<HTMLElement>(
        '[data-activity-live="conversation"] [data-circle-pane-message]',
      );

      expect(rows.length).toBeGreaterThan(0);

      return rows[rows.length - 1] as HTMLElement;
    }, SETTLE);
    const reply = await waitFor(() => {
      const button = message.querySelector<HTMLElement>(
        `[data-chat-actions] button[aria-label="${m.common_actions_reply()}"]`,
      );

      expect(button).not.toBeNull();

      return button as HTMLElement;
    }, SETTLE);
    const chip = `[aria-label="${m.circle_chat_composer_cancel_reply()}"]`;

    fireEvent.click(reply);
    await waitFor(() => expect(canvasElement.querySelector(chip)).not.toBeNull(), SETTLE);
    await waitFor(() => expect(editor.contains(document.activeElement)).toBe(true), SETTLE);
    pressEscape();
    await waitFor(() => expect(canvasElement.querySelector(chip)).toBeNull(), SETTLE);
    expect(editor.contains(document.activeElement)).toBe(true);
    pressEscape();
    await waitFor(
      () =>
        expect(document.activeElement?.getAttribute("data-activity-row")).toBe("v2-rate-limits"),
      SETTLE,
    );
  };
</script>

<Story name="Needs you, a conversation landed" args={{ story: "conversation", theme: "dark" }} />

<Story name="Agent chat with an approval" args={{ story: "approval", theme: "dark" }} />

<Story name="Direct message" args={{ story: "dm", theme: "light" }} />

<Story name="J and K, preview then live" args={{ story: "keys", theme: "dark" }} />

<Story
  name="Mouse entry focuses the composer"
  args={{ story: "keys", theme: "dark" }}
  play={mouseEntryFocusesComposer}
/>

<Story
  name="Keyboard entry keeps focus on the list"
  args={{ story: "keys", theme: "dark" }}
  play={keyboardEntryKeepsTheList}
/>

<Story
  name="Esc peels back to the list"
  args={{ story: "keys", theme: "dark" }}
  play={escapePeelsBackToTheList}
/>

<Story
  name="Esc clears a reply before the list"
  args={{ story: "keys", theme: "dark" }}
  play={escapeClearsTheReplyFirst}
/>

<Story name="Worth knowing" args={{ story: "worthKnowing", theme: "dark" }} />

<Story name="All done" args={{ story: "empty", theme: "dark" }} />

<Story name="Phone, the list" args={{ story: "phoneList", theme: "dark" }} globals={PHONE} />

<Story
  name="Phone, pushed to a conversation"
  args={{ story: "phonePushed", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Needs you, a conversation landed, light"
  args={{ story: "conversation", theme: "light" }}
/>

<Story name="Loading" args={{ story: "conversation", status: "loading", theme: "dark" }} />

<Story name="Error" args={{ story: "conversation", status: "error", theme: "light" }} />
