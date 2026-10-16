import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  AppDeliveryResponseInvalidError,
  AppInstallConfigUnreadableError,
} from "#services/apps/delivery/errors";
import { actionFailureReason, blockHostKind } from "./analytics";
import {
  IntegrationBlockRenderInvalidError,
  IntegrationBlockStaleError,
  IntegrationBlockStateInvalidError,
  IntegrationBlockVersionConflictError,
} from "./errors";

describe("blockHostKind", () => {
  it("names the host kind", () => {
    expect(blockHostKind({ commentId: null, messageId: null })).toBe("conversation");
    expect(blockHostKind({ commentId: "c1", messageId: null })).toBe("reply");
    expect(blockHostKind({ commentId: null, messageId: "m1" })).toBe("message");
  });
});

describe("actionFailureReason", () => {
  it.each([
    [
      new IntegrationBlockRenderInvalidError({ reason: "malformed", path: [], message: "bad" }),
      "invalid_tree",
    ],
    [new IntegrationBlockStateInvalidError({ reason: "invalid", issues: [] }), "invalid_state"],
    [
      new IntegrationBlockVersionConflictError({
        blockId: "b1",
        expectedRevision: 1,
        currentRevision: 2,
      }),
      "conflict",
    ],
    [new AppDeliveryResponseInvalidError({ reason: "NotJson" }), "response_not_json"],
    [new AppInstallConfigUnreadableError({ installId: "i1" }), "install_config_unreadable"],
  ] as const)("names %o as %s", (failure, reason) => {
    expect(Option.getOrNull(actionFailureReason(failure))).toBe(reason);
  });

  it("captures nothing for failures outside the categories", () => {
    expect(
      Option.isNone(
        actionFailureReason(new IntegrationBlockStaleError({ blockId: "b1", revision: 1 })),
      ),
    ).toBe(true);
    expect(Option.isNone(actionFailureReason({ _tag: "IntegrationBlockRenderInvalidError" }))).toBe(
      true,
    );
  });
});
