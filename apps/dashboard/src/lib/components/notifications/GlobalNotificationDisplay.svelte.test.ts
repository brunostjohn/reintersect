import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji/storyCustomEmoji";
import GlobalNotificationDisplay from "./GlobalNotificationDisplay.svelte";
import NotificationTextHarness from "./NotificationTextHarness.test.svelte";

vi.mock("$lib/components/notifications/NotificationItem.svelte", () => ({
  workflowIdToIconMap: {},
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

interface SetupOptions {
  subject?: string;
  contexts?: Map<unknown, unknown>;
  data?: ReadonlyJSONValue;
}

const setup = ({ subject = "New reply", contexts, data = {} }: SetupOptions = {}) => {
  const closeToast = vi.fn();
  const view = render(GlobalNotificationDisplay, {
    organizationId: "organization-1",
    closeToast,
    contexts,
    notification: {
      id: "notification-1",
      memberId: "member-1",
      subject,
      body: "A reply arrived",
      richSubject: null,
      richBody: null,
      notificationType: "new-post-activity",
      redirectUrl: "/circles/engineering/conversation/post-1#reply-reply-1",
      avatar: null,
      data,
      isRead: false,
      isArchived: false,
      isSnoozed: false,
      snoozedUntil: null,
      deliveredAt: [],
      createdAt: 1,
      updatedAt: 1,
      readAt: null,
      firstSeenAt: null,
      archivedAt: null,
      primaryActionLabel: null,
      primaryActionUrl: null,
      secondaryActionLabel: null,
      secondaryActionUrl: null,
      tags: [],
      deleteKeys: [],
      readKeys: [],
      activeEpisodeGroupId: null,
      relevance: null,
    },
  });
  const link = view.getByRole("link");
  const parent = view.container;
  const click = (detail = 1) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail });
    link.dispatchEvent(event);
    return event;
  };
  return { closeToast, link, parent, click, view };
};

test("ordinary pointer presses remain navigable while Sonner marks the press as swiping", async () => {
  vi.useFakeTimers();
  const { link, parent, click, closeToast } = setup();
  parent.dataset.swiping = "true";
  parent.dataset.swiped = "false";
  await fireEvent.pointerDown(link);
  await fireEvent.mouseDown(link);
  await vi.advanceTimersByTimeAsync(30);
  await fireEvent.pointerUp(link);
  await fireEvent.mouseUp(link);

  expect(click().defaultPrevented).toBe(false);
  expect(closeToast).toHaveBeenCalledOnce();
  expect(link.getAttribute("href")).toContain("notificationChannel=toast");
});

test("suppresses a swipe click after Sonner clears its movement flag, then permits another press", async () => {
  const { link, parent, click, closeToast } = setup();
  await fireEvent.pointerDown(link);
  parent.dataset.swiped = "true";
  await fireEvent.pointerUp(link);
  parent.dataset.swiped = "false";

  expect(click().defaultPrevented).toBe(true);
  expect(closeToast).not.toHaveBeenCalled();

  await fireEvent.pointerDown(link);
  await fireEvent.pointerUp(link);
  expect(click().defaultPrevented).toBe(false);
  expect(closeToast).toHaveBeenCalledOnce();
});

test("keyboard activation remains navigable after a swipe", async () => {
  const { link, parent, click, closeToast } = setup();
  parent.dataset.swiped = "true";
  await fireEvent.pointerUp(link);

  expect(click(0).defaultPrevented).toBe(false);
  expect(closeToast).toHaveBeenCalledOnce();
});

test("renders a shortcode as an image through contexts bridged from the stream", () => {
  const onContexts = vi.fn<(contexts: Map<unknown, unknown>) => void>();
  render(NotificationTextHarness, {
    adapter: makeStoryCustomEmojiAdapter(),
    onContexts,
    plain: "",
    rich: null,
    type: "comments",
    memoKey: "bridge",
  });
  const [contexts] = onContexts.mock.calls[0] ?? [];

  const { view } = setup({ subject: "Shipped :shipit: today", contexts });

  expect(view.getByAltText(":shipit:")).not.toBeNull();
});

test("keeps a shortcode as text when no contexts are bridged", () => {
  const { view } = setup({ subject: "Shipped :shipit: today" });

  expect(view.queryByAltText(":shipit:")).toBeNull();
  expect(view.getByText("Shipped :shipit: today")).not.toBeNull();
});

test("draws the mark named by the payload for an agent reply, with no image", () => {
  const { view } = setup({
    data: {
      workflow: "new-post-activity",
      replyAuthors: [{ firstName: "Reintersect", id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" }],
    },
  });

  expect(view.getByRole("img", { name: "Reintersect" })).not.toBeNull();
  expect(view.container.querySelector('svg[viewBox="0 0 342 369"]')).not.toBeNull();
  expect(view.container.querySelector("img")).toBeNull();
});
