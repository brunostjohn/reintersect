import { describe, expect, it } from "vitest";
import { isRunTriggeredByMe } from "$lib/components/agents/model/runOwnership";

describe("isRunTriggeredByMe", () => {
  it("owns a turn it started", () => {
    expect(
      isRunTriggeredByMe({
        conversationOwnerId: "owner",
        generationRequestedById: "me",
        myMemberId: "me",
      }),
    ).toBe(true);
  });

  it("never owns a turn another member started", () => {
    expect(
      isRunTriggeredByMe({
        conversationOwnerId: "owner",
        generationRequestedById: "teammate",
        myMemberId: "me",
      }),
    ).toBe(false);
  });

  it("does not treat a shared conversation's pending turn as the grantee's", () => {
    expect(
      isRunTriggeredByMe({
        conversationOwnerId: "owner",
        generationRequestedById: "owner",
        myMemberId: "grantee",
      }),
    ).toBe(false);
  });

  it("falls back to conversation ownership for rows that predate turn stamping", () => {
    expect(
      isRunTriggeredByMe({
        conversationOwnerId: "me",
        generationRequestedById: null,
        myMemberId: "me",
      }),
    ).toBe(true);

    expect(
      isRunTriggeredByMe({
        conversationOwnerId: "owner",
        generationRequestedById: null,
        myMemberId: "grantee",
      }),
    ).toBe(false);
  });

  it("stays foreign while the conversation row has not synced", () => {
    expect(
      isRunTriggeredByMe({
        conversationOwnerId: undefined,
        generationRequestedById: null,
        myMemberId: "me",
      }),
    ).toBe(false);
  });
});
