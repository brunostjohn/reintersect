import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji/storyCustomEmoji";
import NotificationItem from "./NotificationItem.svelte";
import NotificationTextHarness from "./NotificationTextHarness.test.svelte";
import { useNotificationTargetPrefetch } from "./useNotificationTargetPrefetch.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: Symbol("auth"),
  useAuthContext: () => ({ memberId: "member-1", orgId: "organization-1", userId: "user-1" }),
}));

vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate: vi.fn() }) }));

vi.mock("$lib/components/notifications/useNotificationClick", () => ({
  useNotificationClick: () => vi.fn(),
}));

vi.mock("$lib/components/notifications/useNotificationTargetPrefetch.svelte", () => ({
  useNotificationTargetPrefetch: vi.fn(),
}));

vi.mock("$lib/hooks", () => ({ useRowInteractive: () => ({ ready: true }) }));

vi.mock("$lib/pushNotifications", () => ({ closeBrowserNotificationsByIds: vi.fn() }));

const CREATED_AT = Date.parse("2026-09-16T09:00:00.000Z");

interface NotificationOverrides {
  plainBody?: string;
  richBody?: unknown;
  data?: unknown;
  redirectUrl?: string | null;
}

const notification = (
  relevance: number | null,
  isRead = false,
  {
    plainBody = "Fabia wants the settings rewrite to land before the mobile shell",
    richBody = null,
    data = {},
    redirectUrl = null,
  }: NotificationOverrides = {},
) =>
  ({
    id: "notification-1",
    memberId: "member-1",
    subject: "New conversation in Design systems",
    body: plainBody,
    richSubject: null,
    richBody,
    notificationType: "new-circle-post",
    redirectUrl,
    avatar: null,
    data,
    relevance,
    isRead,
    isArchived: false,
    isSnoozed: false,
    snoozedUntil: null,
    deliveredAt: [],
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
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
  }) as never;

const marker = () => screen.queryByText("Touches your work");
const subject = () => screen.getByText("New conversation in Design systems");
const body = () =>
  screen.getByText("Fabia wants the settings rewrite to land before the mobile shell");

afterEach(cleanup);

describe("NotificationItem touches-your-work marker", () => {
  it("shows the marker once the relevance reaches the threshold", () => {
    render(NotificationItem, { notification: notification(0.34) });

    expect(marker()).not.toBeNull();
  });

  it("shows the marker for a comfortably relevant notification", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()).not.toBeNull();
  });

  it("hides the marker just below the threshold", () => {
    render(NotificationItem, { notification: notification(0.33) });

    expect(marker()).toBeNull();
  });

  it("hides the marker while the notification has never been scored", () => {
    render(NotificationItem, { notification: notification(null) });

    expect(marker()).toBeNull();
  });

  it("keeps the subject and body beside the marker", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(subject()).not.toBeNull();
    expect(body()).not.toBeNull();
  });
});

describe("NotificationItem touches-your-work placement", () => {
  it("puts the marker above the subject instead of inside the body row", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()?.nextElementSibling).toBe(subject());
    expect(subject().nextElementSibling).toBe(body());
    expect(body().parentElement).toBe(marker()?.parentElement);
  });

  it("marks an unread row that leads the inbox in the accent hue", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()?.className).toContain("text-brand-700");
  });

  it("keeps the marker without the accent once the row is read", () => {
    render(NotificationItem, { notification: notification(0.82, true) });

    expect(marker()?.className).toContain("text-muted-foreground");
    expect(marker()?.className).not.toContain("text-brand");
  });
});

describe("NotificationItem body lines", () => {
  const CALL_BODY = "In Partner launch with Fabia.\nLast time: Bruno said he'd send the brief.";

  const withWorkflow = (workflow: string) =>
    ({
      ...(notification(null) as object),
      body: CALL_BODY,
      notificationType: workflow,
      data: { workflow },
    }) as never;

  const bodyOf = () => screen.getByText(/Last time: Bruno said/);

  it("keeps a call reminder's last-time line on its own line", () => {
    render(NotificationItem, { notification: withWorkflow("call-reminder") });

    expect(bodyOf().className).toContain("whitespace-pre-line");
    expect(bodyOf().className).toContain("line-clamp-3");
    expect(bodyOf().className).not.toContain("line-clamp-2");
  });

  it("keeps every other workflow to two collapsed lines", () => {
    render(NotificationItem, { notification: withWorkflow("new-circle-post") });

    expect(bodyOf().className).toContain("line-clamp-2");
    expect(bodyOf().className).not.toContain("whitespace-pre-line");
  });
});

describe("NotificationItem text", () => {
  const customEmojiContexts = () => {
    const onContexts = vi.fn<(contexts: Map<unknown, unknown>) => void>();
    render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      onContexts,
      plain: "",
      rich: null,
      type: "comments",
      memoKey: "contexts",
    });

    return onContexts.mock.calls[0]?.[0];
  };

  it("clamps the subject to one line", () => {
    render(NotificationItem, { notification: notification(null) });

    expect(subject().className).toContain("line-clamp-1");
    expect(subject().className).not.toContain("truncate");
  });

  it("renders a plain shortcode in the body as its custom emoji", () => {
    render(NotificationItem, {
      props: { notification: notification(null, false, { plainBody: "Shipped :shipit: today" }) },
      context: customEmojiContexts(),
    });

    expect(screen.getByAltText(":shipit:")).not.toBeNull();
  });

  it("renders the rich body document instead of the plain body", () => {
    render(NotificationItem, {
      props: {
        notification: notification(null, false, {
          plainBody: "Shipped :shipit: today",
          richBody: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Shipped " },
                  { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
                ],
              },
            ],
          },
        }),
      },
      context: customEmojiContexts(),
    });

    const image = screen.getByAltText(":shipit:");

    expect(image.closest(".notification-rich-text")?.className).toContain("line-clamp-2");
  });
});

describe("NotificationItem agent reply author", () => {
  const agentAuthor = { firstName: "Reintersect", id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" };
  const replyNotification = (replyAuthors: readonly unknown[]) =>
    notification(null, false, { data: { workflow: "new-post-activity", replyAuthors } });
  const markOf = (container: HTMLElement) => container.querySelector('svg[viewBox="0 0 342 369"]');

  it("draws the mark named by the payload instead of an image for the agent alone", () => {
    const { container } = render(NotificationItem, {
      notification: replyNotification([agentAuthor]),
    });

    expect(screen.getByRole("img", { name: "Reintersect" })).not.toBeNull();
    expect(markOf(container)).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('a[href*="people"]')).toBeNull();
  });

  it("keeps the agent in the stack beside two people", () => {
    const { container } = render(NotificationItem, {
      notification: replyNotification([
        agentAuthor,
        { id: "member-1", kind: "member", firstName: "Ada" },
        { id: "member-2", kind: "member", firstName: "Grace" },
      ]),
    });
    const stack = container.querySelector('[role="img"][aria-label]');

    expect(stack?.contains(markOf(container))).toBe(true);
    expect(stack?.children.length).toBe(4);
  });
});

describe("NotificationItem destination preloads", () => {
  const redirectUrl = "/circles/engineering/conversation/post-1#reply-reply-1";
  const destination = () => vi.mocked(useNotificationTargetPrefetch).mock.lastCall?.[0]();

  it("releases a read target and rearms it when marked unread", async () => {
    const component = render(NotificationItem, {
      notification: notification(null, false, { redirectUrl }),
    });
    expect(destination()).toBe(redirectUrl);

    await component.rerender({ notification: notification(null, true, { redirectUrl }) });
    expect(destination()).toBeUndefined();

    await component.rerender({ notification: notification(null, false, { redirectUrl }) });
    expect(destination()).toBe(redirectUrl);
  });

  it("preloads an already-read destination only while focus intent is active", async () => {
    render(NotificationItem, { notification: notification(null, true, { redirectUrl }) });
    expect(destination()).toBeUndefined();

    await fireEvent.focusIn(screen.getByRole("link"));
    expect(vi.mocked(useNotificationTargetPrefetch).mock.lastCall?.[1]?.()).toBe(true);
    expect(destination()).toBe(redirectUrl);

    await fireEvent.focusOut(screen.getByRole("link"));
    expect(destination()).toBeUndefined();
  });
});
