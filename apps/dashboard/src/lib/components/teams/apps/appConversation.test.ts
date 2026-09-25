import { describe, expect, it } from "vitest";
import { isRevoked, isSubscribed, isUnpromotedAppConversation } from "./appConversation";

describe("isUnpromotedAppConversation", () => {
  it("is true for an app conversation that was never promoted", () => {
    expect(isUnpromotedAppConversation({ appStreamId: "stream-1", promotedAt: null })).toBe(true);
  });

  it("is false once the conversation is promoted", () => {
    expect(isUnpromotedAppConversation({ appStreamId: "stream-1", promotedAt: 10 })).toBe(false);
  });

  it("is false for a member conversation", () => {
    expect(isUnpromotedAppConversation({ appStreamId: null, promotedAt: null })).toBe(false);
  });
});

describe("isSubscribed", () => {
  it("treats a missing subscription row as subscribed", () => {
    expect(isSubscribed({ subscriptions: undefined })).toBe(true);
    expect(isSubscribed({})).toBe(true);
  });

  it("reads the explicit subscription flag", () => {
    expect(isSubscribed({ subscriptions: { subscribed: true } })).toBe(true);
    expect(isSubscribed({ subscriptions: { subscribed: false } })).toBe(false);
  });
});

describe("isRevoked", () => {
  it("is true only when revokedAt is set", () => {
    expect(isRevoked({ revokedAt: 5 })).toBe(true);
    expect(isRevoked({ revokedAt: null })).toBe(false);
    expect(isRevoked({})).toBe(false);
  });
});
