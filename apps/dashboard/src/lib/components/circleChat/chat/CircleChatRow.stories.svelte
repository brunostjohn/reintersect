<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ChatHintArrivalPlayground from "./ChatHintArrivalPlayground.svelte";
  import ChatRowsPlayground from "./ChatRowsPlayground.svelte";
  import { HINT_ARRIVING_ID, HINT_LONG_ID } from "./hintScenarioFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Message rows",
    component: ChatRowsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const editOwnMessage = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-chat-message="theo-follow"]');
    if (row === null) throw new Error("Own message is missing");

    await userEvent.hover(row);
    await userEvent.click(within(row).getByRole("button", { name: m.common_actions_edit() }));
    await waitFor(() => expect(row.querySelector('[contenteditable="true"]')).not.toBeNull());
    await userEvent.click(
      within(row).getByRole("button", { name: m.circle_chat_stream_edit_cancel() }),
    );
    await userEvent.hover(row);
    await userEvent.click(within(row).getByRole("button", { name: m.common_a11y_more_options() }));
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getByRole("menuitem", {
          name: m.common_actions_reply(),
        }),
      ).toBeVisible(),
    );
  };

  const hoverMessage = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-chat-message="ada-pricing"]');
    if (row === null) return;

    await userEvent.hover(row);
    await expect(row.querySelector("[data-chat-actions]")).not.toBeNull();
  };

  const tapMessage = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-chat-message="ada-pricing"]');
    const body = row?.querySelector<HTMLElement>("[data-chat-body]");
    if (row === null || body == null) throw new Error("Message is missing");

    await waitFor(() => expect(row.querySelector("[data-chat-actions]")).not.toBeNull());
    body.dispatchEvent(new Event("touchstart", { bubbles: true }));
    body.click();
    await waitFor(() =>
      expect(within(row).getByRole("button", { name: m.common_actions_reply() })).toBeVisible(),
    );
  };

  const filteredRowsStayInactive = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const dimmed = canvasElement.querySelector<HTMLElement>('[data-chat-emphasis="focusDimmed"]');
    if (dimmed === null) throw new Error("Expected a filtered-out message");

    await expect(dimmed.querySelector("[inert]")).not.toBeNull();
    await expect(dimmed.querySelector("[data-chat-actions]")).toBeNull();
    await userEvent.click(dimmed);
    await waitFor(() => expect(canvasElement.querySelector("[inert]")).toBeNull());
  };

  const STATUS_SETTLE = { timeout: 5000 };

  const markerOf = (canvasElement: HTMLElement, messageId: string) =>
    canvasElement.querySelector<HTMLElement>(
      `[data-chat-message="${messageId}"] [data-chat-status-marker]`,
    );

  const showsStatusMarkers = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(
      () =>
        expect(canvasElement.querySelectorAll("[data-chat-status-marker]").length).toBeGreaterThan(
          0,
        ),
      STATUS_SETTLE,
    );
    await expect(canvasElement.querySelector("[data-chat-status-dnd]")).not.toBeNull();
  };

  const showsStatusTooltip = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const marker = await waitFor(() => {
      const found = markerOf(canvasElement, "kai-asks");

      if (found === null) throw new Error("No status marker yet");

      return found;
    }, STATUS_SETTLE);

    await userEvent.hover(marker);
    await waitFor(() => {
      const trigger = markerOf(canvasElement, "kai-asks");

      if (!trigger?.hasAttribute("data-state")) throw new Error("Tooltip not armed yet");
    }, STATUS_SETTLE);

    const trigger = markerOf(canvasElement, "kai-asks");

    if (trigger === null) return;

    await userEvent.unhover(trigger);
    await userEvent.hover(trigger);
    await waitFor(
      () =>
        expect(document.body.querySelector("[data-tooltip-content]")).toHaveTextContent(
          /Do not disturb · until/,
        ),
      STATUS_SETTLE,
    );
  };

  const hintOf = (canvasElement: HTMLElement, messageId: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-hint="${messageId}"]`);

  const showsHints = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const hint = hintOf(canvasElement, HINT_ARRIVING_ID);

    await expect(hint).not.toBeNull();
    await expect(hint?.querySelectorAll("[data-chat-hint-source]").length).toBe(3);
    await waitFor(() =>
      expect(
        hintOf(canvasElement, HINT_LONG_ID)?.querySelector("[data-chat-hint-toggle]"),
      ).not.toBeNull(),
    );
  };

  const opensLongHint = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const toggle = await waitFor(() => {
      const found = hintOf(canvasElement, HINT_LONG_ID)?.querySelector<HTMLElement>(
        "[data-chat-hint-toggle]",
      );

      if (found == null) throw new Error("No clamp toggle yet");

      return found;
    });

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  };

  const showsNoHints = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(canvasElement.querySelector("[data-chat-hint]")).toBeNull();
  };

  const hintArrives = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(hintOf(canvasElement, HINT_ARRIVING_ID)).toBeNull();
    await waitFor(() => expect(hintOf(canvasElement, HINT_ARRIVING_ID)).not.toBeNull(), {
      timeout: 5000,
    });
  };

  const openMoreMenu = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-chat-message="theo-follow"]');
    if (row === null) return;

    await userEvent.hover(row);

    const more = row.querySelector<HTMLElement>("[data-chat-actions] button:last-of-type");
    if (more !== null) await userEvent.click(more);
  };
</script>

<Story name="Conversation, dark" args={{ scenario: "conversation", theme: "dark" }} />

<Story name="Conversation, light" args={{ scenario: "conversation", theme: "light" }} />

<Story
  name="Conversation, phone"
  args={{ scenario: "conversation", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Focused on one conversation, dark"
  args={{ scenario: "conversation", theme: "dark", initialFocus: "typing" }}
  play={filteredRowsStayInactive}
/>

<Story
  name="Focused on one conversation, light"
  args={{ scenario: "conversation", theme: "light", initialFocus: "pricing" }}
/>

<Story
  name="Hover shows the action bar"
  args={{ scenario: "conversation", theme: "dark" }}
  play={hoverMessage}
/>

<Story
  name="Hover shows the action bar, light"
  args={{ scenario: "conversation", theme: "light" }}
  play={hoverMessage}
/>

<Story
  name="Tap pins the action bar, phone"
  args={{ scenario: "conversation", theme: "dark" }}
  globals={PHONE}
  play={tapMessage}
/>

<Story
  name="More menu on your own message"
  args={{ scenario: "conversation", theme: "dark" }}
  play={openMoreMenu}
/>

<Story
  name="Editing your own message"
  args={{ scenario: "conversation", theme: "dark", editingId: "theo-follow" }}
/>

<Story
  name="Replying keeps the message highlighted, dark"
  args={{ scenario: "conversation", theme: "dark", replyingId: "kai-asks" }}
/>

<Story
  name="Replying keeps the message highlighted, light"
  args={{ scenario: "conversation", theme: "light", replyingId: "kai-asks" }}
/>

<Story name="Small talk and unfiled, dark" args={{ scenario: "unfiled", theme: "dark" }} />

<Story name="Attachments of each kind, dark" args={{ scenario: "attachments", theme: "dark" }} />

<Story name="Attachments of each kind, light" args={{ scenario: "attachments", theme: "light" }} />

<Story
  name="Attachments among messages, dark"
  args={{ scenario: "attachmentsInContext", theme: "dark" }}
/>

<Story
  name="Attachments among messages, light"
  args={{ scenario: "attachmentsInContext", theme: "light" }}
/>

<Story
  name="Attachments among messages, phone"
  args={{ scenario: "attachmentsInContext", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Unread divider, dark" args={{ scenario: "unread", theme: "dark" }} />

<Story name="Unread divider, light" args={{ scenario: "unread", theme: "light" }} />

<Story name="Loading rows" args={{ loading: true, theme: "dark" }} />

<Story
  name="Member statuses, dark"
  args={{ scenario: "conversation", theme: "dark", memberStatuses: true }}
  play={showsStatusMarkers}
/>

<Story
  name="Member statuses, light"
  args={{ scenario: "conversation", theme: "light", memberStatuses: true }}
/>

<Story
  name="Member statuses, phone"
  args={{ scenario: "conversation", theme: "dark", memberStatuses: true }}
  globals={PHONE}
/>

<Story
  name="Member status tooltip"
  args={{ scenario: "conversation", theme: "dark", memberStatuses: true }}
  play={showsStatusTooltip}
/>

<Story
  name="Narrow container"
  args={{ scenario: "conversation", theme: "dark", width: "narrow" }}
/>

<Story
  name="Quiet hints with sources, dark"
  args={{ scenario: "hints", theme: "dark" }}
  play={showsHints}
/>

<Story name="Quiet hints with sources, light" args={{ scenario: "hints", theme: "light" }} />

<Story
  name="Quiet hints with sources, phone"
  args={{ scenario: "hints", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Quiet hint, long answer opened"
  args={{ scenario: "hints", theme: "dark" }}
  play={opensLongHint}
/>

<Story
  name="Questions Reintersect couldn't answer"
  args={{ scenario: "hintsUnanswered", theme: "dark" }}
  play={showsNoHints}
/>

<Story asChild name="Quiet hint arriving, dark" play={hintArrives}>
  <ChatHintArrivalPlayground theme="dark" />
</Story>

<Story asChild name="Quiet hint arriving, light">
  <ChatHintArrivalPlayground theme="light" />
</Story>

<Story
  name="Agent name and timestamp in a narrow row"
  args={{ scenario: "agent", theme: "dark", width: "narrow" }}
/>

<Story name="List alignment, dark" args={{ scenario: "lists", theme: "dark" }} />

<Story name="List alignment, light" args={{ scenario: "lists", theme: "light" }} />

<Story
  name="Edit own message from toolbar"
  args={{ scenario: "conversation", theme: "dark" }}
  play={editOwnMessage}
/>

<Story name="Edited lists, dark" args={{ scenario: "editedLists", theme: "dark" }} />

<Story
  name="Edited lists, phone"
  args={{ scenario: "editedLists", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story
  name="Editing a list"
  args={{ scenario: "editedLists", theme: "dark", editingId: "edited-bulletList" }}
/>
