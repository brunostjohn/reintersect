import { describe, expect, it } from "@effect/vitest";
import {
  AppDeliveryResponseInvalidError,
  AppDeliveryStatusError,
  AppDeliveryTimeoutError,
  AppDeliveryUnreachableError,
  AppDevServerOfflineError,
} from "@reintersect/effect/services";
import { storedFailureReason } from "./failures";

describe("storedFailureReason", () => {
  it("stores a dev install with no connected dev server as dev_offline", () => {
    expect(storedFailureReason(new AppDevServerOfflineError({ installId: "i1" }))).toBe(
      "dev_offline",
    );
  });

  it("keeps the other delivery failures on their own reasons", () => {
    const reasons = [
      new AppDeliveryTimeoutError({ deliveryClass: "interactive" }),
      new AppDeliveryStatusError({ status: 500 }),
      new AppDeliveryResponseInvalidError({ reason: "NotJson" }),
      new AppDeliveryUnreachableError(),
    ].map(storedFailureReason);

    expect(reasons).toEqual(["timeout", "app_error", "invalid_answer", "unreachable"]);
  });
});
