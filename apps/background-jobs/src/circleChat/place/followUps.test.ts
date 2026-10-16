import type { AppliedMessage } from "#circleChat/place/apply";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { RECHECK_DELAY } from "#circleChat/constants";
import { settledOutcome } from "#circleChat/place/apply";
import { placementFollowUps } from "#circleChat/place/followUps";

const applied = (message: Partial<AppliedMessage> & Pick<AppliedMessage, "messageId">) => ({
  fromPostId: null,
  toPostId: null,
  outcome: "applied" as const,
  filing: "machine" as const,
  ...message,
});

const messages = [
  applied({ messageId: "first-a", toPostId: "post-a" }),
  applied({ messageId: "first-b", toPostId: "post-a" }),
  applied({ messageId: "moved", fromPostId: "post-a", toPostId: "post-b" }),
  applied({ messageId: "confirmed", fromPostId: "post-d", toPostId: "post-d" }),
  applied({ messageId: "chatter" }),
  applied({
    messageId: "pinned",
    toPostId: "post-c",
    outcome: "skipped_explicit",
    filing: "explicit",
  }),
];

describe("placementFollowUps", () => {
  it("schedules the re-check, card refreshes, memory, search sync and first-filing bursts", () => {
    const followUps = placementFollowUps({
      pass: "place",
      applied: messages,
      unsettledIds: ["first-b", "lost", "first-b"],
      remaining: true,
    });

    expect(followUps).toEqual({
      recheck: Option.some({ messageIds: ["first-b", "lost"], delay: RECHECK_DELAY }),
      cardRefresh: ["post-a", "post-b", "post-d"],
      memoryExtraction: ["post-a", "post-b"],
      searchSync: ["first-a", "first-b", "moved", "confirmed", "chatter"],
      burstNotifications: [{ postId: "post-a", messageIds: ["first-a", "first-b"] }],
      filed: [
        { messageId: "first-a", fromPostId: null, toPostId: "post-a" },
        { messageId: "first-b", fromPostId: null, toPostId: "post-a" },
        { messageId: "moved", fromPostId: "post-a", toPostId: "post-b" },
      ],
      continuePlacement: true,
      promises: false,
    });
  });

  it("never re-checks or re-notifies after a re-check pass", () => {
    const followUps = placementFollowUps({
      pass: "recheck",
      applied: messages,
      unsettledIds: ["first-b"],
      remaining: false,
    });

    expect(followUps.recheck).toEqual(Option.none());
    expect(followUps.burstNotifications).toEqual([]);
    expect(followUps.cardRefresh).toEqual(["post-a", "post-b", "post-d"]);
    expect(followUps.memoryExtraction).toEqual(["post-a", "post-b"]);
  });
});

describe("settledOutcome", () => {
  it("reads what the placement core did under the team lock", () => {
    const state = (postId: string | null, filing: AppliedMessage["filing"]) =>
      Option.some({ postId, filing });

    expect(settledOutcome(state("post-a", "machine"), "post-a")).toBe("applied");
    expect(settledOutcome(state(null, "machine"), null)).toBe("applied");
    expect(settledOutcome(state("post-z", "explicit"), "post-a")).toBe("skipped_explicit");
    expect(settledOutcome(state("post-z", "corrected"), "post-a")).toBe("skipped_person");
    expect(settledOutcome(state(null, "pending"), "post-a")).toBe("stale");
    expect(settledOutcome(Option.none(), "post-a")).toBe("stale");
  });
});
