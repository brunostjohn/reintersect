import { describe, expect, it } from "vitest";
import { publicLinkFreshness } from "./publicLinkFreshness";

const snapshot = { includeReplies: true, sourceCountAtSnapshot: 4, decisionId: null };

const post = (replyCount: number) =>
  ({ kind: "post", postId: "post-1", teamId: "team-1", replyCount, unsupported: false }) as const;

const chat = (eventCount: number) =>
  ({
    kind: "agentChat",
    conversationId: "conversation-1",
    ownerMemberId: "member-1",
    eventCount,
  }) as const;

const passport = (nodeCount: number) =>
  ({ kind: "passport", memberId: "member-1", nodeCount }) as const;

const decision = (currentDecisionId: string) =>
  ({
    kind: "decision",
    postId: "post-1",
    teamId: "team-1",
    currentDecisionId,
    unsupported: false,
  }) as const;

describe("publicLinkFreshness", () => {
  it("counts replies added since the snapshot", () => {
    expect(publicLinkFreshness({ link: snapshot, source: post(7) })).toEqual({
      tag: "newReplies",
      count: 3,
    });
    expect(publicLinkFreshness({ link: snapshot, source: post(4) })).toEqual({ tag: "asOf" });
  });

  it("ignores new replies when the link leaves replies out", () => {
    expect(
      publicLinkFreshness({ link: { ...snapshot, includeReplies: false }, source: post(9) }),
    ).toEqual({ tag: "asOf" });
  });

  it("clamps at zero when replies were deleted after the snapshot", () => {
    expect(publicLinkFreshness({ link: snapshot, source: post(1) })).toEqual({ tag: "asOf" });
  });

  it("counts new chat turns as messages, two events per turn, rounding a lone event down", () => {
    expect(publicLinkFreshness({ link: snapshot, source: chat(10) })).toEqual({
      tag: "newMessages",
      count: 3,
    });
    expect(publicLinkFreshness({ link: snapshot, source: chat(7) })).toEqual({
      tag: "newMessages",
      count: 1,
    });
    expect(publicLinkFreshness({ link: snapshot, source: chat(5) })).toEqual({ tag: "asOf" });
    expect(publicLinkFreshness({ link: snapshot, source: chat(2) })).toEqual({ tag: "asOf" });
  });

  it("counts things added to a passport since the snapshot, clamping at zero", () => {
    const link = { ...snapshot, includeReplies: false, sourceCountAtSnapshot: 40 };

    expect(publicLinkFreshness({ link, source: passport(43) })).toEqual({
      tag: "newThings",
      count: 3,
    });
    expect(publicLinkFreshness({ link, source: passport(40) })).toEqual({ tag: "asOf" });
    expect(publicLinkFreshness({ link, source: passport(38) })).toEqual({ tag: "asOf" });
  });

  it("reports a new decision version when the current decision moved on", () => {
    const link = { ...snapshot, sourceCountAtSnapshot: 0, decisionId: "decision-1" };

    expect(publicLinkFreshness({ link, source: decision("decision-1") })).toEqual({
      tag: "asOf",
    });
    expect(publicLinkFreshness({ link, source: decision("decision-2") })).toEqual({
      tag: "newVersion",
    });
  });
});
