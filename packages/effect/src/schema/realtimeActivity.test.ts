import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ActivityStateSchema } from "./realtimeActivity";

describe("ActivityStateSchema", () => {
  it("defaults the presence fields absent from pre-rollout payloads", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
    });

    expect(decoded.focused).toBe(false);
    expect(decoded.viewingDmMemberId).toBeNull();
  });

  it("keeps explicitly sent presence fields", () => {
    const decoded = Schema.decodeUnknownSync(ActivityStateSchema)({
      observedPostIds: [],
      watchedTypingScopes: [],
      viewingPostId: null,
      focused: true,
      viewingDmMemberId: "member-1",
    });

    expect(decoded.focused).toBe(true);
    expect(decoded.viewingDmMemberId).toBe("member-1");
  });
});
