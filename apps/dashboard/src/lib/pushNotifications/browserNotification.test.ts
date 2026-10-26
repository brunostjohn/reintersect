import type {
  NotificationDelivery,
  Notification as ReintersectNotification,
} from "@reintersect/effect/schema";
import { NotificationKeys } from "@reintersect/effect/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeBrowserNotificationsByIds,
  getBrowserNotificationIds,
  isEphemeralNotificationData,
  shouldCloseBrowserNotification,
  toBrowserNotificationArgs,
} from "$lib/pushNotifications/browserNotification";

const notification: ReintersectNotification = {
  id: "notification-1",
  memberId: "member-1",
  subject: "A useful subject",
  body: "A useful body",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  deliveredAt: [],
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  avatar: "https://example.com/avatar.png",
  tags: [],
  deleteKeys: [NotificationKeys.post("post-1")],
  readKeys: [],
  data: {},
  redirectUrl: "/circles/general/conversation/post-1",
  notificationType: "reply-created",
};
const delivery: NotificationDelivery = { ...notification, organizationId: "organization-1" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("toBrowserNotificationArgs", () => {
  it("maps a notification to browser notification arguments", () => {
    expect(toBrowserNotificationArgs(delivery)).toEqual([
      "A useful subject",
      {
        body: "A useful body",
        data: {
          id: "notification-1",
          notificationType: "unknown",
          organizationId: "organization-1",
          redirectUrl: "/circles/general/conversation/post-1",
        },
        icon: "https://example.com/avatar.png",
        tag: "notification-1",
      },
    ]);
  });

  it("ignores the rich text twin when building browser notification copy", () => {
    const richText = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Rich copy" }] }],
    };

    const richDelivery = { ...delivery, richSubject: richText, richBody: richText };

    expect(toBrowserNotificationArgs(richDelivery)).toEqual(toBrowserNotificationArgs(delivery));
  });

  it("marks transport-only notifications for click and badge behavior", () => {
    expect(
      toBrowserNotificationArgs({
        ...delivery,
        data: { ephemeral: true },
      })[1].data,
    ).toEqual({
      ephemeral: true,
      notificationType: "unknown",
      id: "notification-1",
      organizationId: "organization-1",
      redirectUrl: "/circles/general/conversation/post-1",
    });
    expect(isEphemeralNotificationData({ ephemeral: true })).toBe(true);
    expect(isEphemeralNotificationData({ ephemeral: false })).toBe(false);
    expect(isEphemeralNotificationData(null)).toBe(false);
  });

  it("formats the episode-start push from structured post activity data", () => {
    expect(
      toBrowserNotificationArgs({
        ...delivery,
        body: "The first line",
        data: {
          browserTag: "new-post-activity:post-1",
          postTitle: "Post title",
          replyAuthors: [{ firstName: "Alice" }],
          replyCount: 1,
          threadCount: 1,
          workflow: "new-post-activity",
          workflowVariant: "single",
        },
      }),
    ).toEqual([
      "Post title",
      expect.objectContaining({
        body: 'Alice: "The first line"',
        tag: "new-post-activity:post-1",
      }),
    ]);
  });

  it("keeps the Activity subject and focus on the notification so a click can land there", () => {
    const [, options] = toBrowserNotificationArgs({
      ...delivery,
      data: {
        browserTag: "conversation:post-1",
        activitySubjectKey: "conversation:post-1",
        activityFocus: "o:status:change-1",
      },
    });

    expect(options.data).toEqual(
      expect.objectContaining({
        activitySubjectKey: "conversation:post-1",
        activityFocus: "o:status:change-1",
      }),
    );
  });

  it("keeps the first reply excerpt when its author has no display name", () => {
    expect(
      toBrowserNotificationArgs({
        ...delivery,
        body: "Visible reply\nSecond line",
        data: {
          postTitle: "Post title",
          replyAuthors: [{ firstName: null }],
          replyCount: 1,
          threadCount: 1,
          workflow: "new-post-activity",
          workflowVariant: "single",
        },
      }),
    ).toEqual(["Post title", expect.objectContaining({ body: "Visible reply" })]);
  });

  it("reuses an episode tag and requests attention for digest checkpoints", () => {
    expect(
      toBrowserNotificationArgs({
        ...delivery,
        data: {
          browserRenotify: true,
          browserTag: "new-post-activity:post-1",
          postTitle: "Post title",
          replyAuthors: [
            { firstName: "Alice" },
            { firstName: "Bob" },
            { firstName: "Charlie" },
            { firstName: "Diana" },
          ],
          replyCount: 12,
          threadCount: 3,
          workflow: "new-post-activity",
          workflowVariant: "multiple",
        },
      }),
    ).toEqual([
      "Post title",
      expect.objectContaining({
        body: "Alice, Bob and 2 others · 12 replies in 3 threads",
        renotify: true,
        tag: "new-post-activity:post-1",
      }),
    ]);
  });
});

describe("app stream episodes", () => {
  const appStreamData = {
    workflow: "app-stream-activity",
    workflowVariant: "multiple",
    delivery: "instant",
    browserTag: "app-stream-activity:stream-1",
    circleId: "circle-1",
    appStreamId: "stream-1",
    appStreamName: "GitHub",
    conversationCount: 2,
    newConversationCount: 1,
    eventCount: 5,
    conversations: [
      { postId: "post-1", title: "Deploy failed" },
      { postId: "post-2", title: "Deploy recovered" },
    ],
  };

  it("replaces the stream's episode notification quietly", () => {
    const [subject, options] = toBrowserNotificationArgs({
      ...delivery,
      data: { ...appStreamData, browserRenotify: false },
    });

    expect(subject).toBe("A useful subject");
    expect(options.tag).toBe("app-stream-activity:stream-1");
    expect(options).not.toHaveProperty("renotify");
  });

  it("requests attention only when the episode asks to renotify", () => {
    const [, options] = toBrowserNotificationArgs({
      ...delivery,
      data: { ...appStreamData, browserRenotify: true },
    });

    expect(options.tag).toBe("app-stream-activity:stream-1");
    expect(options).toHaveProperty("renotify", true);
  });
});

describe("shouldCloseBrowserNotification", () => {
  const target = {
    tag: "notification-1",
    data: {
      id: "notification-1",
    },
  };

  it("matches the stored ID or browser tag", () => {
    expect(shouldCloseBrowserNotification(target, { idx: ["notification-1"] })).toBe(true);
    expect(
      shouldCloseBrowserNotification({ ...target, data: undefined }, { idx: ["notification-1"] }),
    ).toBe(true);
  });

  it("closes nothing for empty or unrelated matchers", () => {
    expect(shouldCloseBrowserNotification(target, {})).toBe(false);
    expect(shouldCloseBrowserNotification(target, { idx: [] })).toBe(false);
    expect(
      shouldCloseBrowserNotification(target, {
        idx: ["notification-2"],
      }),
    ).toBe(false);
  });
});

describe("browser notification registration", () => {
  it("enumerates exact notification IDs with the tag as a fallback", async () => {
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: () =>
          Promise.resolve({
            getNotifications: () =>
              Promise.resolve([
                { data: { id: "notification-1" }, tag: "tag-1" },
                { data: {}, tag: "notification-2" },
                { data: { id: "notification-1" }, tag: "duplicate" },
              ]),
          }),
      },
    });

    await expect(getBrowserNotificationIds()).resolves.toEqual([
      "notification-1",
      "notification-2",
    ]);
  });

  it("closes only browser notifications with a matching ID or tag", async () => {
    const first = {
      close: vi.fn(),
      data: { id: "notification-1" },
      tag: "notification-1",
    };
    const second = {
      close: vi.fn(),
      data: { id: "notification-2" },
      tag: "notification-2",
    };
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: () =>
          Promise.resolve({
            getNotifications: () => Promise.resolve([first, second]),
          }),
      },
    });

    await closeBrowserNotificationsByIds(["notification-2"]);

    expect(first.close).not.toHaveBeenCalled();
    expect(second.close).toHaveBeenCalledOnce();
  });

  it("treats missing service-worker state as an empty notification list", async () => {
    vi.stubGlobal("navigator", {});

    await expect(getBrowserNotificationIds()).resolves.toEqual([]);
    await expect(closeBrowserNotificationsByIds(["notification-1"])).resolves.toBeUndefined();
  });

  it("treats unsupported notification enumeration as an empty notification list", async () => {
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: () => Promise.resolve({}),
      },
    });

    await expect(getBrowserNotificationIds()).resolves.toEqual([]);
    await expect(closeBrowserNotificationsByIds(["notification-1"])).resolves.toBeUndefined();
  });
});
