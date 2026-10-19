import type { ChatPrimaryAction } from "$lib/components/circleChat/types";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatMessageActionsHarness from "./ChatMessageActionsHarness.test.svelte";

const writable = vi.hoisted(() => ({ current: true }));

beforeEach(() => {
  writable.current = true;
});

vi.mock("./chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: { reactionTeamId: "team-launch", useWritable: () => writable },
  }),
}));

vi.mock("$lib/components/teams/postView/ReactionPicker.svelte", async () => ({
  default: (await import("./ReactionPickerFixture.test.svelte")).default,
}));

const TOOLTIP_TRIGGER = "[data-tooltip-trigger]";

const replyButton = () => screen.getByRole("button", { name: m.common_actions_reply() });

const moreButton = () => screen.getByRole("button", { name: m.common_a11y_more_options() });

const toolbarIcons = () => document.querySelectorAll("[data-chat-actions] svg");

const mountToolbar = (open: boolean, onEdit?: () => void) => {
  const onReply = vi.fn();
  const onMore = vi.fn();
  const primaryAction: ChatPrimaryAction = onEdit
    ? { kind: "edit", onSelect: onEdit }
    : { kind: "reply", onSelect: onReply };
  const { rerender } = render(ChatMessageActionsHarness, { open, primaryAction, onMore });
  flushSync();

  return { onReply, onMore, hover: () => rerender({ open: true, primaryAction, onMore }) };
};

afterEach(cleanup);

describe("ChatMessageActions", () => {
  it.each([false, true])("hides editing and replying in a read-only toolbar (open: %s)", (open) => {
    writable.current = false;
    mountToolbar(open, vi.fn());

    expect(screen.queryByRole("button", { name: m.common_actions_edit() })).toBeNull();
    expect(screen.queryByRole("button", { name: m.common_actions_reply() })).toBeNull();
    expect(screen.getByRole("button", { name: m.common_actions_copy_link() })).toBeTruthy();
  });

  it("renders plain buttons with no tooltips until the row is hovered", () => {
    mountToolbar(false);

    expect(document.querySelector("[data-chat-actions]")).not.toBeNull();
    expect(document.querySelectorAll(TOOLTIP_TRIGGER)).toHaveLength(0);
    expect(screen.queryByRole("button", { name: m.common_actions_reply() })).not.toBeNull();
  });

  it("mounts no button components or icons until the row is hovered or focused", async () => {
    const toolbar = mountToolbar(false);

    expect(toolbarIcons()).toHaveLength(0);
    expect(document.querySelectorAll("[data-chat-actions] button")).toHaveLength(4);

    await toolbar.hover();

    expect(toolbarIcons().length).toBeGreaterThan(0);
    expect(document.querySelectorAll("[data-chat-actions] button")).toHaveLength(4);
  });

  it("opens the more menu from the stand-in by handing the click to the live button", async () => {
    const toolbar = mountToolbar(false);

    await fireEvent.click(moreButton());
    flushSync();

    expect(toolbar.onMore).toHaveBeenCalledOnce();
    expect(toolbarIcons().length).toBeGreaterThan(0);
  });

  it("mounts the tooltips once the row is hovered", async () => {
    const toolbar = mountToolbar(false);

    await toolbar.hover();

    expect(document.querySelectorAll(TOOLTIP_TRIGGER).length).toBeGreaterThan(0);
  });

  it("replies from a plain button", async () => {
    const toolbar = mountToolbar(false);

    await fireEvent.click(replyButton());

    expect(toolbar.onReply).toHaveBeenCalledOnce();
  });

  it("edits from a plain button when editing is available", async () => {
    const onEdit = vi.fn();
    const toolbar = mountToolbar(false, onEdit);

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_edit() }));

    expect(onEdit).toHaveBeenCalledOnce();
    expect(toolbar.onReply).not.toHaveBeenCalled();
  });

  it("keeps the edit action when the row toolbar becomes interactive", async () => {
    const onEdit = vi.fn();
    const toolbar = mountToolbar(false, onEdit);

    await toolbar.hover();
    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_edit() }));

    expect(onEdit).toHaveBeenCalledOnce();
    expect(toolbar.onReply).not.toHaveBeenCalled();
  });

  it("keeps keyboard focus on the same action when it goes live", () => {
    mountToolbar(false);

    replyButton().focus();
    flushSync();

    expect(document.querySelectorAll(TOOLTIP_TRIGGER).length).toBeGreaterThan(0);
    expect(document.activeElement).toBe(replyButton());
  });

  it("opens the reaction picker from the plain smiley", async () => {
    mountToolbar(false);

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_add_reaction() }));
    flushSync();

    expect(screen.queryByTestId("reaction-picker-open")).not.toBeNull();
  });

  it.each([
    [false, true],
    [true, false],
  ])("hides the toolbar below desktop width unless pinned (pinned: %s)", (pinned, hidden) => {
    render(ChatMessageActionsHarness, {
      open: true,
      pinned,
      primaryAction: { kind: "reply", onSelect: vi.fn() },
    });
    flushSync();

    expect(document.querySelector("[data-chat-actions]")?.classList.contains("max-lg:hidden")).toBe(
      hidden,
    );
  });

  it("hands the conversation pane intent to the plain and the live open button", async () => {
    const attached: Array<HTMLElement> = [];
    const props = {
      open: false,
      primaryAction: { kind: "reply", onSelect: vi.fn() } satisfies ChatPrimaryAction,
      onOpenConversation: vi.fn(),
      openConversationIntent: (element: HTMLElement) => {
        attached.push(element);
      },
    };
    const openButton = () =>
      screen.getByRole("button", { name: m.circle_chat_stream_action_open_conversation() });
    const { rerender } = render(ChatMessageActionsHarness, props);
    flushSync();

    const standIn = openButton();

    expect(attached.at(-1)).toBe(standIn);

    await rerender({ ...props, open: true });

    expect(openButton()).not.toBe(standIn);
    expect(attached.at(-1)).toBe(openButton());
    expect(openButton().querySelector("svg")).not.toBeNull();
  });
});

it.each([false, true])(
  "shows copying then confirmation and restores the link (open: %s)",
  async (open) => {
    const pending = Promise.withResolvers<void>();
    const onCopyLink = vi.fn(() => pending.promise);
    render(ChatMessageActionsHarness, {
      open,
      primaryAction: { kind: "reply", onSelect: vi.fn() },
      onCopyLink,
    });
    const button = () => screen.getByRole("button", { name: m.common_actions_copy_link() });

    await fireEvent.click(button());
    await waitFor(() => expect(button().getAttribute("aria-busy")).toBe("true"));
    expect(button().querySelector(".animate-spin")).not.toBeNull();
    await fireEvent.click(button());
    expect(onCopyLink).toHaveBeenCalledOnce();
    pending.resolve();

    await screen.findByText(m.common_status_copied());
    expect(button().getAttribute("aria-busy")).toBeNull();
    await waitFor(() => expect(screen.queryByText(m.common_status_copied())).toBeNull(), {
      timeout: 2500,
    });
    expect(button().querySelector(".lucide-link")).not.toBeNull();
  },
);

it("shows failure without claiming a copy succeeded and allows retry", async () => {
  const onCopyLink = vi
    .fn()
    .mockRejectedValueOnce(new Error("Clipboard blocked"))
    .mockResolvedValue(undefined);
  render(ChatMessageActionsHarness, {
    open: true,
    primaryAction: { kind: "reply", onSelect: vi.fn() },
    onCopyLink,
  });
  const button = screen.getByRole("button", { name: m.common_actions_copy_link() });

  await fireEvent.click(button);
  await screen.findByText(m.common_feedback_copy_failed_try_again());
  expect(screen.queryByText(m.common_status_copied())).toBeNull();
  await fireEvent.click(button);
  await screen.findByText(m.common_status_copied());
  expect(onCopyLink).toHaveBeenCalledTimes(2);
});
