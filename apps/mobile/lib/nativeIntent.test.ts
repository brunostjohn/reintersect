/// <reference types="jest" />

import { redirectSystemPath } from "@/app/+native-intent";
import { savePendingInviteCode, savePendingInviteId } from "@/lib/pendingInvite";

jest.mock("@/lib/pendingInvite", () => ({
  savePendingInviteCode: jest.fn(),
  savePendingInviteId: jest.fn(),
}));

describe("native web links", () => {
  it("serializes dynamic agent targets for Expo Router", () => {
    const webUrl = "https://app.reintersect.com/agents/chat-1#agent-message-1";
    const route = redirectSystemPath({ path: webUrl, initial: true });

    expect(route).toContain("/agent/chat-1");
    expect(route).toContain("messageId=message-1");
    expect(route).not.toBe(webUrl);
  });

  it("lands notification links on the Inbox tab", () => {
    const route = redirectSystemPath({
      path: "https://app.reintersect.com/notifications",
      initial: true,
    });
    expect(route).toContain("(inbox)");
  });

  it("hands workspace imports to the web handoff screen", () => {
    const route = redirectSystemPath({
      path: "https://app.reintersect.com/settings/workspace/imports",
      initial: true,
    });
    expect(route).toBe(`/web?path=${encodeURIComponent("/settings/workspace/imports")}`);
  });
});

describe("app scheme links", () => {
  it("stores the invite and opens onboarding for accept-invite links", () => {
    const route = redirectSystemPath({
      path: "com.reintersect.mobile://auth/accept-invite?id=invite-1",
      initial: true,
    });

    expect(route).toBe("/onboarding");
    expect(savePendingInviteId).toHaveBeenCalledWith("invite-1");
  });

  it("keeps the invite code from referral links and opens sign in", () => {
    const route = redirectSystemPath({
      path: "https://app.reintersect.com/auth?code=HOPPER-3",
      initial: true,
    });

    expect(route).toBe("/login");
    expect(savePendingInviteCode).toHaveBeenCalledWith("HOPPER-3");
  });

  it("maps web paths opened through the app scheme", () => {
    expect(redirectSystemPath({ path: "com.reintersect.mobile:///settings", initial: false })).toBe(
      "/settings",
    );
    expect(redirectSystemPath({ path: "com.reintersect.mobile://auth", initial: false })).toBe(
      "/login",
    );
  });

  it("leaves native routes and dev client links untouched", () => {
    const nativeRoute = "com.reintersect.mobile://circle/frens";
    const devClient = "exp+reintersect://expo-development-client/?url=http%3A%2F%2F127.0.0.1";

    expect(redirectSystemPath({ path: nativeRoute, initial: true })).toBe(nativeRoute);
    expect(redirectSystemPath({ path: devClient, initial: true })).toBe(devClient);
  });
});
