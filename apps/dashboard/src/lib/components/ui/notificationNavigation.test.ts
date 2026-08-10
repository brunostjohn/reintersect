import { describe, expect, it } from "vitest";
import {
  getNotificationNavigationIntent,
  getNotificationNavigationMessage,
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
});

describe("notification workspace navigation", () => {
  it("encodes the organization and local target path", () => {
    const path = toNotificationOpenPath({
      organizationId: "organization-1",
      origin: ORIGIN,
      redirectUrl: "https://app.reintersect.com/circles/general?tab=all",
    });

    expect(getNotificationNavigationIntent(new URL(path, ORIGIN))).toEqual({
      organizationId: "organization-1",
      targetPath: "/circles/general?tab=all",
    });
  });

  it("navigates directly when the organization is absent", () => {
    expect(
      toNotificationOpenPath({
        organizationId: undefined,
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
        targetPath: "//evil.example",
      }),
    ).toBeUndefined();
  });

  it("decodes service-worker navigation messages", () => {
    expect(
      getNotificationNavigationMessage({
        type: "openNotification",
        organizationId: "organization-1",
        targetPath: "/people/member-1",
      }),
    ).toEqual({
      organizationId: "organization-1",
      targetPath: "/people/member-1",
    });
  });
});
