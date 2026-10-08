import { OtherNotificationType } from "@linear/sdk";
import { describe, expect, it } from "vitest";
import { OtherNotificationTypeValues } from "./otherNotificationTypes";

describe("OtherNotificationTypeValues", () => {
  it("matches the Linear SDK enum", () => {
    expect(OtherNotificationTypeValues).toEqual(OtherNotificationType);
  });
});
