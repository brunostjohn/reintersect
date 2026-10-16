import { describe, expect, it } from "@effect/vitest";
import { ConnectCircleReadOnlyError } from "#errors/connect";
import {
  AppDeliveryTimeoutError,
  AppDevServerOfflineError,
  AppInstallConfigUnreadableError,
} from "#services/apps/delivery/errors";
import {
  IntegrationBlockFinalError,
  IntegrationBlockForbiddenError,
  IntegrationBlockStaleError,
  IntegrationBlockVersionConflictError,
} from "./errors";
import { dispatchFailureReason } from "./invocation";

describe("dispatchFailureReason", () => {
  it.each([
    [new IntegrationBlockForbiddenError({ blockId: "b1", reason: "access" }), "forbidden"],
    [new ConnectCircleReadOnlyError(), "forbidden"],
    [new IntegrationBlockFinalError({ blockId: "b1" }), "closed"],
    [new IntegrationBlockStaleError({ blockId: "b1", revision: 2 }), "stale"],
    [
      new IntegrationBlockVersionConflictError({
        blockId: "b1",
        expectedRevision: 1,
        currentRevision: 2,
      }),
      "stale",
    ],
    [new AppDevServerOfflineError({ installId: "i1" }), "unavailable"],
    [new AppInstallConfigUnreadableError({ installId: "i1" }), "unavailable"],
    [new AppDeliveryTimeoutError({ deliveryClass: "interactive" }), "failed"],
  ] as const)("maps %o to %s", (failure, reason) => {
    expect(dispatchFailureReason(failure)).toBe(reason);
  });

  it("classifies leaf errors, not tag strings", () => {
    expect(dispatchFailureReason({ _tag: "IntegrationBlockForbiddenError" })).toBe("failed");
  });
});
