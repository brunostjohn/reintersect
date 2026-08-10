import { describe, expect, it } from "vitest";
import { conversationPairLockMemberId } from "#locking";

describe("conversationPairLockMemberId", () => {
  it("selects the same member regardless of conversation direction", () => {
    expect(conversationPairLockMemberId("member-b", "member-a")).toBe("member-a");
    expect(conversationPairLockMemberId("member-a", "member-b")).toBe("member-a");
  });

  it("selects the member for a self-conversation", () => {
    expect(conversationPairLockMemberId("member-a", "member-a")).toBe("member-a");
  });
});
