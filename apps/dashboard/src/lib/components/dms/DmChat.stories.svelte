<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DmChatPlayground from "./DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Chat",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${id}"]`);

  const showsThread = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "dm-hold")).not.toBeNull(), SETTLE);
    expect(
      rowOf(canvasElement, "dm-signed")?.querySelector("[data-chat-reply-line]"),
    ).not.toBeNull();
    expect(canvasElement.querySelector("[data-chat-edited]")).not.toBeNull();
  };

  const jumpsToTheOriginal = async ({ canvasElement }: PlayContext) => {
    const jump = await waitFor(() => {
      const button = rowOf(canvasElement, "dm-signed")?.querySelector<HTMLElement>(
        "[data-chat-reply-jump]",
      );
      if (button === null || button === undefined) throw new Error("No reply line yet");

      return button;
    }, SETTLE);

    await userEvent.click(jump);
    await waitFor(
      () =>
        expect(
          rowOf(canvasElement, "dm-contract")?.closest("[data-navigation-target]"),
        ).not.toBeNull(),
      SETTLE,
    );
  };

  const showsCalls = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-chat-call="call-live"]')).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll("[data-chat-call]")).toHaveLength(6);
  };

  const keepsLegacyImagesInline = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "dm-legacy-photo")).not.toBeNull(), SETTLE);

    const legacy = rowOf(canvasElement, "dm-legacy-photo");

    expect(legacy?.querySelector("[data-chat-body] .tiptap-image")).not.toBeNull();
    expect(legacy?.querySelector("[data-chat-tray]")).toBeNull();
    expect(rowOf(canvasElement, "dm-photo")?.querySelector("[data-chat-tray]")).not.toBeNull();
  };

  const hoverActions = async (row: HTMLElement) => {
    await waitFor(async () => {
      await userEvent.unhover(row);
      await userEvent.hover(row);
      const actions = row.querySelector("[data-chat-actions]");
      await expect(actions).toHaveStyle({ pointerEvents: "auto" });
    }, SETTLE);
  };

  const messageActions = async ({ canvasElement }: PlayContext) => {
    const own = await waitFor(() => {
      const row = rowOf(canvasElement, "dm-signed");
      if (row?.querySelector("[data-chat-actions]") == null)
        throw new Error("Own message actions are not ready");

      return row;
    }, SETTLE);
    const other = await waitFor(() => {
      const row = rowOf(canvasElement, "dm-hold");
      if (row?.querySelector("[data-chat-actions]") == null)
        throw new Error("Partner message actions are not ready");

      return row;
    }, SETTLE);

    await hoverActions(own);
    await userEvent.click(within(own).getByRole("button", { name: m.common_actions_edit() }));
    await waitFor(() => expect(own.querySelector('[contenteditable="true"]')).not.toBeNull());
    await userEvent.click(
      within(own).getByRole("button", { name: m.circle_chat_stream_edit_cancel() }),
    );

    await hoverActions(other);
    await userEvent.click(within(other).getByRole("button", { name: m.common_actions_reply() }));
    await waitFor(() => expect(other.hasAttribute("data-reply-target")).toBe(true));

    await hoverActions(own);
    await userEvent.click(within(own).getByRole("button", { name: m.common_a11y_more_options() }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.common_actions_reply(),
      }),
    );
    await waitFor(() => expect(own.hasAttribute("data-reply-target")).toBe(true));
  };
</script>

<Story name="Loading" args={{ state: "loading" }} />

<Story name="Error" args={{ state: "error" }} />

<Story name="Empty" args={{ state: "empty" }} />

<Story name="Populated, dark" args={{ theme: "dark" }} play={showsThread} />

<Story name="Message actions" args={{ theme: "dark" }} play={messageActions} />

<Story name="Message actions, light" args={{ theme: "light" }} play={messageActions} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story
  name="Inline reply jumps to the original"
  args={{ theme: "dark" }}
  play={jumpsToTheOriginal}
/>

<Story name="Opens at the unread divider" args={{ theme: "dark", rows: "long", unreadCount: 3 }} />

<Story
  name="Attachments of each kind"
  args={{ theme: "dark", rows: "attachments" }}
  play={keepsLegacyImagesInline}
/>

<Story name="Call rows, dark" args={{ theme: "dark", rows: "calls" }} play={showsCalls} />

<Story name="Call rows, light" args={{ theme: "light", rows: "calls" }} />

<Story name="Long history" args={{ theme: "dark", rows: "long" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, call rows" args={{ theme: "dark", rows: "calls" }} globals={PHONE} />
