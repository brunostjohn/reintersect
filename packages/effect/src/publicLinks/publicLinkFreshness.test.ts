import { describe, expect, it } from "vitest";
import { publicLinkFreshness } from "./publicLinkFreshness";

const SNAPSHOT_AT = Date.UTC(2026, 9, 12, 9);

const snapshot = {
  includeReplies: true,
  sourceCountAtSnapshot: 4,
  decisionId: null,
  shape: "whole",
  snapshotAt: SNAPSHOT_AT,
} as const;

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

const message = (editedAt: number | null) =>
  ({
    kind: "chatMessage",
    messageId: "message-1",
    teamId: "team-1",
    editedAt,
    unsupported: false,
  }) as const;

interface ConversationOverrides {
  readonly messageCount?: number;
  readonly cardRevision?: number;
  readonly phaseChangedAt?: number;
  readonly currentDecisionId?: string | null;
}

const conversation = (overrides: ConversationOverrides) =>
  ({
    kind: "chatConversation",
    postId: "post-1",
    teamId: "team-1",
    messageCount: 4,
    cardRevision: 4,
    phaseChangedAt: SNAPSHOT_AT - 1,
    currentDecisionId: null,
    unsupported: false,
    ...overrides,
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

  it("flags a shared message only when it was edited after the snapshot", () => {
    expect(publicLinkFreshness({ link: snapshot, source: message(null) })).toEqual({
      tag: "asOf",
    });
    expect(publicLinkFreshness({ link: snapshot, source: message(SNAPSHOT_AT - 1) })).toEqual({
      tag: "asOf",
    });
    expect(publicLinkFreshness({ link: snapshot, source: message(SNAPSHOT_AT + 1) })).toEqual({
      tag: "edited",
    });
  });

  it("counts every message filed into a whole conversation since the snapshot", () => {
    expect(
      publicLinkFreshness({ link: snapshot, source: conversation({ messageCount: 9 }) }),
    ).toEqual({ tag: "newMessages", count: 5 });
    expect(
      publicLinkFreshness({ link: snapshot, source: conversation({ messageCount: 2 }) }),
    ).toEqual({ tag: "asOf" });
    expect(
      publicLinkFreshness({ link: snapshot, source: conversation({ cardRevision: 8 }) }),
    ).toEqual({ tag: "asOf" });
  });

  it("says an outcome moved on when the card, the status or the Decision changed", () => {
    const link = { ...snapshot, shape: "outcome" } as const;

    expect(publicLinkFreshness({ link, source: conversation({ messageCount: 40 }) })).toEqual({
      tag: "asOf",
    });
    expect(publicLinkFreshness({ link, source: conversation({ cardRevision: 5 }) })).toEqual({
      tag: "movedOn",
    });
    expect(
      publicLinkFreshness({ link, source: conversation({ phaseChangedAt: SNAPSHOT_AT + 1 }) }),
    ).toEqual({ tag: "movedOn" });
    expect(
      publicLinkFreshness({ link, source: conversation({ currentDecisionId: "decision-1" }) }),
    ).toEqual({ tag: "movedOn" });
  });

  it("says a story moved on once its document changed after the snapshot", () => {
    const story = (docRevision: number) =>
      ({
        kind: "story",
        storyId: "story-1",
        teamId: null,
        audience: "workspace",
        ownerMemberId: null,
        closed: false,
        docRevision,
      }) as const;

    expect(publicLinkFreshness({ link: snapshot, source: story(5) })).toEqual({
      tag: "movedOn",
    });
    expect(publicLinkFreshness({ link: snapshot, source: story(4) })).toEqual({ tag: "asOf" });
  });
});
