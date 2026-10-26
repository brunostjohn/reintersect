import { describe, expect, it } from "vitest";
import { decodeBrowserNotificationData } from "$lib/pushNotifications/browserNotification";
import {
  getNotificationNavigationIntent,
  getNotificationNavigationMessage,
  notificationTargetUrl,
  toAppPath,
  toNotificationOpenPath,
} from "./notificationNavigation";

const ORIGIN = "http://localhost:5173";

describe("toAppPath", () => {
  it("converts backend notification URLs to local app paths", () => {
    expect(
      toAppPath(
        "https://app.reintersect.com/circles/general/conversation/post-1?tab=all#reply-1",
        ORIGIN,
      ),
    ).toBe("/circles/general/conversation/post-1?tab=all#reply-1");
  });

  it("keeps the app stream filter on a circle apps URL", () => {
    expect(
      toAppPath("https://app.reintersect.com/circles/general/app-streams?stream=stream-1", ORIGIN),
    ).toBe("/circles/general/app-streams?stream=stream-1");
    expect(toAppPath("/circles/general/app-streams?stream=stream-1", ORIGIN)).toBe(
      "/circles/general/app-streams?stream=stream-1",
    );
  });
});

describe("notification workspace navigation", () => {
  it("encodes the organization and local target path", () => {
    const path = toNotificationOpenPath({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "new-direct-message",
      channel: "web_push",
      origin: ORIGIN,
      redirectUrl: "https://app.reintersect.com/circles/general?tab=all",
    });

    expect(getNotificationNavigationIntent(new URL(path, ORIGIN))).toEqual({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "new-direct-message",
      channel: "web_push",
      targetPath: "/circles/general?tab=all",
    });
  });

  it("round-trips an app stream apps URL through the open path", () => {
    const path = toNotificationOpenPath({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "app-stream-activity",
      channel: "notification_center",
      origin: ORIGIN,
      redirectUrl: "https://app.reintersect.com/circles/general/app-streams?stream=stream-1",
    });

    expect(getNotificationNavigationIntent(new URL(path, ORIGIN))).toEqual({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "app-stream-activity",
      channel: "notification_center",
      targetPath: "/circles/general/app-streams?stream=stream-1",
    });
  });

  it("navigates directly when the organization is absent", () => {
    expect(
      toNotificationOpenPath({
        organizationId: undefined,
        notificationId: "notification-1",
        notificationType: "new-direct-message",
        channel: "web_push",
        origin: ORIGIN,
        redirectUrl: "/circles/general",
      }),
    ).toBe("/circles/general");
  });

  it("rejects protocol-relative target paths", () => {
    const url = new URL(
      "/open-notification?notificationOrganization=organization-1&notificationTarget=%2F%2Fevil.example",
      ORIGIN,
    );

    expect(getNotificationNavigationIntent(url)).toBeUndefined();
    expect(
      getNotificationNavigationMessage({
        type: "openNotification",
        organizationId: "organization-1",
        notificationId: "notification-1",
        notificationType: "new-direct-message",
        channel: "web_push",
        targetPath: "//evil.example",
      }),
    ).toBeUndefined();
  });

  it("decodes service-worker navigation messages", () => {
    expect(
      getNotificationNavigationMessage({
        type: "openNotification",
        organizationId: "organization-1",
        notificationId: "notification-1",
        notificationType: "new-direct-message",
        channel: "web_push",
        targetPath: "/people/member-1",
      }),
    ).toEqual({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "new-direct-message",
      channel: "web_push",
      targetPath: "/people/member-1",
    });
  });
});

describe("notification attribution", () => {
  it.each(["notification_center", "toast", "browser", "web_push", "desktop"] as const)(
    "preserves %s through URL navigation",
    (channel) => {
      const path = toNotificationOpenPath({
        organizationId: "org",
        notificationId: "id",
        notificationType: "new-direct-message",
        channel,
        origin: ORIGIN,
        redirectUrl: "/notifications",
      });
      expect(getNotificationNavigationIntent(new URL(path, ORIGIN))).toMatchObject({
        notificationId: "id",
        notificationType: "new-direct-message",
        channel,
      });
    },
  );

  it("rejects missing correlation and unrecognized channels", () => {
    expect(
      getNotificationNavigationMessage({
        type: "openNotification",
        organizationId: "org",
        targetPath: "/notifications",
      }),
    ).toBeUndefined();
    expect(
      getNotificationNavigationMessage({
        type: "openNotification",
        organizationId: "org",
        targetPath: "/notifications",
        notificationId: "id",
        notificationType: "new-direct-message",
        channel: "arbitrary",
      }),
    ).toBeUndefined();
  });
});

it("navigates stored browser notifications that predate type metadata", () => {
  const stored = decodeBrowserNotificationData({
    id: "notification-1",
    organizationId: "org",
    redirectUrl: "/notifications",
  });
  expect(
    getNotificationNavigationMessage({
      type: "openNotification",
      organizationId: stored?.organizationId,
      targetPath: stored?.redirectUrl,
      notificationId: stored?.id,
      notificationType: stored?.notificationType,
      channel: "web_push",
    }),
  ).toMatchObject({
    notificationId: "notification-1",
    notificationType: "unknown",
    targetPath: "/notifications",
    channel: "web_push",
  });
});

it.each([undefined, null, ""])(
  "does not serialize a missing notification ID (%s) into an analytics intent",
  (notificationId) => {
    const path = toNotificationOpenPath({
      organizationId: "org",
      notificationId,
      notificationType: "new-direct-message",
      channel: "web_push",
      origin: ORIGIN,
      redirectUrl: "/notifications",
    });
    expect(path).toBe("/notifications");
    expect(getNotificationNavigationIntent(new URL(path, ORIGIN))).toBeUndefined();
  },
);

describe("notificationTargetUrl", () => {
  const redirectUrl = "https://app.reintersect.com/circles/general/conversation/post-1#reply-1";

  it("opens Activity at the push's subject and focus", () => {
    const target = notificationTargetUrl({
      data: { activitySubjectKey: "conversation:post-1", activityFocus: "o:status:change-1" },
      redirectUrl,
    });

    expect(target).toBe(
      "/activity?subject=conversation%3Apost-1&focus=o%3Astatus%3Achange-1&from=push",
    );
  });

  it("opens Activity at the subject when the push has no focus", () => {
    expect(
      notificationTargetUrl({ data: { activitySubjectKey: "dm:member-2" }, redirectUrl }),
    ).toBe("/activity?subject=dm%3Amember-2&from=push");
  });

  it("keeps the redirect for a push that isn't an Activity push", () => {
    expect(notificationTargetUrl({ data: { browserTag: "x" }, redirectUrl })).toBe(redirectUrl);
    expect(notificationTargetUrl({ data: undefined, redirectUrl: null })).toBeNull();
  });

  it("wraps the Activity target in the open-notification path", () => {
    const path = toNotificationOpenPath({
      organizationId: "organization-1",
      notificationId: "notification-1",
      notificationType: "new-direct-message",
      channel: "web_push",
      origin: ORIGIN,
      redirectUrl: notificationTargetUrl({
        data: { activitySubjectKey: "dm:member-2" },
        redirectUrl,
      }),
    });

    expect(getNotificationNavigationIntent(new URL(path, ORIGIN))?.targetPath).toBe(
      "/activity?subject=dm%3Amember-2&from=push",
    );
  });
});
