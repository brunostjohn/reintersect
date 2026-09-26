import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  parseReintersectReferenceLocation,
  parseReintersectReferenceUrl,
  ReintersectReferenceDetails,
  ReintersectReferenceTarget,
} from "./reintersect";

const isTarget = Schema.is(ReintersectReferenceTarget);

const isDetails = Schema.is(ReintersectReferenceDetails);

const CONVERSATION = "https://app.reintersect.com/circles/eng/conversation/post_1";

describe("parseReintersectReferenceUrl", () => {
  it("reads a conversation and drops its query and reply hash", () => {
    expect(parseReintersectReferenceUrl(`${CONVERSATION}?from=inbox#reply-r1`)).toStrictEqual({
      provider: "reintersect",
      kind: "post",
      identifier: "post_1",
      url: CONVERSATION,
    });
  });

  it("reads a decision hash on a conversation", () => {
    expect(parseReintersectReferenceUrl(`${CONVERSATION}#decision-dec_1`)).toStrictEqual({
      provider: "reintersect",
      kind: "decision",
      identifier: "dec_1",
      postId: "post_1",
      url: `${CONVERSATION}#decision-dec_1`,
    });
  });

  it("reads an agent chat", () => {
    expect(
      parseReintersectReferenceUrl("https://app.reintersect.com/agents/conv_1/"),
    ).toStrictEqual({
      provider: "reintersect",
      kind: "agent",
      identifier: "conv_1",
      url: "https://app.reintersect.com/agents/conv_1",
    });
  });

  it.each([
    "https://dev.dashboard-internal.corp.reintersect.com/agents/conv_1",
    "http://localhost:5173/agents/conv_1",
    "http://127.0.0.1:5173/agents/conv_1",
  ])("accepts the app host of %s", (value) => {
    expect(parseReintersectReferenceUrl(value)?.identifier).toBe("conv_1");
  });

  it.each([
    "https://example.com/agents/conv_1",
    "http://app.reintersect.com/agents/conv_1",
    "https://app.reintersect.com:8443/agents/conv_1",
    "https://localhost/agents/conv_1",
    "https://reintersect.com/agents/conv_1",
    "https://evil.app.reintersect.com.example.com/agents/conv_1",
    "https://app.reintersect.com/circles/eng",
    "https://app.reintersect.com/people/person_1",
    "https://app.reintersect.com/settings",
  ])("rejects %s", (value) => {
    expect(parseReintersectReferenceUrl(value)).toBeUndefined();
  });

  it("accepts an extra origin", () => {
    expect(
      parseReintersectReferenceUrl("https://rei.localhost/agents/conv_1", {
        extraOrigins: ["https://rei.localhost"],
      })?.url,
    ).toBe("https://rei.localhost/agents/conv_1");
    expect(parseReintersectReferenceUrl("https://rei.localhost/agents/conv_1")).toBeUndefined();
  });
});

describe("parseReintersectReferenceLocation", () => {
  it("reads the path on any host", () => {
    expect(parseReintersectReferenceLocation("https://rei.localhost/agents/conv_1")?.kind).toBe(
      "agent",
    );
  });
});

describe("ReintersectReferenceTarget", () => {
  it.each([CONVERSATION, `${CONVERSATION}#decision-dec_1`, "https://app.reintersect.com/agents/c"])(
    "accepts the parsed target of %s",
    (value) => {
      expect(isTarget(parseReintersectReferenceUrl(value))).toBe(true);
    },
  );

  it("rejects a target whose ids disagree with its url", () => {
    expect(
      isTarget({ provider: "reintersect", kind: "post", identifier: "post_2", url: CONVERSATION }),
    ).toBe(false);
    expect(
      isTarget({
        provider: "reintersect",
        kind: "decision",
        identifier: "dec_1",
        postId: "post_2",
        url: `${CONVERSATION}#decision-dec_1`,
      }),
    ).toBe(false);
    expect(
      isTarget({ provider: "reintersect", kind: "agent", identifier: "post_1", url: CONVERSATION }),
    ).toBe(false);
  });
});

describe("ReintersectReferenceDetails", () => {
  const base = {
    provider: "reintersect",
    identifier: "post_1",
    url: CONVERSATION,
    title: "Launch plan",
    description: null,
  } as const;

  it("accepts each kind with full access", () => {
    expect(
      isDetails({
        ...base,
        kind: "post",
        access: "full",
        circleId: "team_1",
        circleName: "Engineering",
        circleSlug: "eng",
        circleEmoji: null,
        authorMemberId: "member_1",
        authorName: "Ada",
        replyCount: 3,
        createdAt: "2026-09-01T00:00:00.000Z",
        lastActivityAt: null,
        decision: { decisionId: "dec_1", title: "Ship Friday" },
      }),
    ).toBe(true);
    expect(
      isDetails({
        ...base,
        kind: "decision",
        access: "full",
        postId: "post_1",
        circleId: "team_1",
        status: "current",
        outcome: "Ship Friday",
        ownerMemberIds: ["member_1"],
        ownerNames: ["Ada"],
        resolvedByName: null,
        decidedAt: "2026-09-01T00:00:00.000Z",
      }),
    ).toBe(true);
    expect(
      isDetails({
        ...base,
        kind: "agent",
        access: "full",
        summary: null,
        lastActivityAt: null,
        ownerMemberId: "member_1",
        messageCount: 4,
      }),
    ).toBe(true);
  });

  it("accepts a restricted record without its fields", () => {
    expect(isDetails({ ...base, kind: "decision", access: "restricted" })).toBe(true);
  });

  it("rejects a full record without its fields", () => {
    expect(isDetails({ ...base, kind: "post", access: "full" })).toBe(false);
  });
});
