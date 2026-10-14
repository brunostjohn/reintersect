import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatMessageActionsHarness from "./ChatMessageActionsHarness.test.svelte";

vi.mock("./chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    surface: { reactionTeamId: "team-launch", useWritable: () => ({ current: true }) },
  }),
}));

vi.mock("$lib/components/teams/postView/ReactionPicker.svelte", async () => ({
  default: (await import("./ReactionPickerFixture.test.svelte")).default,
}));

const TOOLTIP_TRIGGER = "[data-tooltip-trigger]";

const replyButton = () => screen.getByRole("button", { name: m.common_actions_reply() });

const moreButton = () => screen.getByRole("button", { name: m.common_a11y_more_options() });

const toolbarIcons = () => document.querySelectorAll("[data-chat-actions] svg");

const mountToolbar = (open: boolean) => {
  const onReply = vi.fn();
  const onMore = vi.fn();
  const { rerender } = render(ChatMessageActionsHarness, { open, onReply, onMore });
  flushSync();

  return { onReply, onMore, hover: () => rerender({ open: true, onReply, onMore }) };
};

afterEach(cleanup);

describe("ChatMessageActions", () => {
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

  it("hands the conversation pane intent to the plain and the live open button", async () => {
    const attached: Array<HTMLElement> = [];
    const props = {
      open: false,
      onReply: vi.fn(),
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
