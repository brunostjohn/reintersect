import { describe, expect, it } from "vitest";
import {
  canonicalPostNotificationFields,
  canonicalThreadNotificationFields,
  resolvePostNotificationPreference,
  resolveThreadNotificationMute,
} from "#mutations/notificationPreferences";

describe("notification preference compatibility", () => {
  it("prefers canonical post and thread values", () => {
    expect(
      resolvePostNotificationPreference({
        notificationPreference: "muted",
        receiveNotifications: true,
      }),
    ).toBe("muted");
    expect(
      resolveThreadNotificationMute({ notificationsMuted: false, receiveNotifications: false }),
    ).toBe(false);
  });

  it("decodes legacy receiveNotifications values", () => {
    expect(
      resolvePostNotificationPreference({
        notificationPreference: null,
        receiveNotifications: true,
      }),
    ).toBe("following");
    expect(
      resolvePostNotificationPreference({
        notificationPreference: null,
        receiveNotifications: false,
      }),
    ).toBe("muted");
    expect(
      resolveThreadNotificationMute({ notificationsMuted: null, receiveNotifications: true }),
    ).toBe(false);
    expect(
      resolveThreadNotificationMute({ notificationsMuted: null, receiveNotifications: false }),
    ).toBe(true);
  });

  it("produces consistent canonical field pairs", () => {
    expect(canonicalPostNotificationFields("default")).toEqual({
      notificationPreference: "default",
      receiveNotifications: false,
    });
    expect(canonicalPostNotificationFields("following")).toEqual({
      notificationPreference: "following",
      receiveNotifications: true,
    });
    expect(canonicalThreadNotificationFields(false)).toEqual({
      notificationsMuted: false,
      receiveNotifications: true,
    });
  });
});
