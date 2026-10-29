import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  parseReintersectReferenceLocation,
  parseReintersectReferenceUrl,
  ReintersectReferenceTarget,
} from "./reintersect";
import { ReintersectReferenceDetails } from "./reintersectDetails";

const isTarget = Schema.is(ReintersectReferenceTarget);

const isDetails = Schema.is(ReintersectReferenceDetails);

const CONVERSATION = "https://app.reintersect.com/circles/eng/conversation/post_1";

const CALL = `${CONVERSATION}/call/call_1`;

const MESSAGE = "https://app.reintersect.com/circles/eng#chat-message_1";

const RECAP = `${CALL}/summary`;

const STORY = "https://app.reintersect.com/stories/story_1";

const PERSON = "https://app.reintersect.com/people/member_1";

const CIRCLE = "https://app.reintersect.com/circles/eng";

describe("parseReintersectReferenceUrl", () => {
  it("reads a circle chat permalink and preserves its message identity", () => {
    expect(
      parseReintersectReferenceUrl(
        "https://app.reintersect.com/circles/eng/?from=inbox#chat-message_1",
      ),
    ).toStrictEqual({
      provider: "reintersect",
      kind: "message",
      identifier: "message_1",
      url: MESSAGE,
    });
  });

  it.each(["#chat-", "#reply-message_1", "#message-message_1"])(
    "does not invent a chat reference from %s",
    (hash) => {
      expect(
        parseReintersectReferenceUrl(`https://app.reintersect.com/circles/eng${hash}`),
      ).toBeUndefined();
    },
  );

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

  it("reads a call room", () => {
    expect(parseReintersectReferenceUrl(`${CALL}/?from=echo`)).toStrictEqual({
      provider: "reintersect",
      kind: "call",
      identifier: "call_1",
      postId: "post_1",
      url: CALL,
    });
  });

  it("reads a call recap and keeps the cited segment without the source", () => {
    expect(
      parseReintersectReferenceUrl(`${RECAP}?source=citation&segment=14#transcript`),
    ).toStrictEqual({
      provider: "reintersect",
      kind: "call",
      identifier: "call_1",
      postId: "post_1",
      url: `${RECAP}?segment=14`,
    });
  });

  it("reads a call recap anchored to a chat message", () => {
    expect(parseReintersectReferenceUrl(`${RECAP}?message=msg_1`)).toStrictEqual({
      provider: "reintersect",
      kind: "call",
      identifier: "call_1",
      postId: "post_1",
      url: `${RECAP}?pane=chat&message=msg_1`,
    });
  });

  it("reads a call recap with no anchor, or an unreadable one, as the recap", () => {
    expect(parseReintersectReferenceUrl(`${RECAP}?segment=-1&message=`)?.url).toBe(RECAP);
    expect(parseReintersectReferenceUrl(RECAP)?.url).toBe(RECAP);
  });

  it("drops an anchor on a call room, which has no transcript to land on", () => {
    expect(parseReintersectReferenceUrl(`${CALL}?segment=3`)?.url).toBe(CALL);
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
    `${CONVERSATION}/call`,
    `${CALL}/transcript`,
    "https://example.com/circles/eng/conversation/post_1/call/call_1",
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

describe("story, person and circle targets", () => {
  it("reads a story and drops its query and hash", () => {
    expect(parseReintersectReferenceUrl(`${STORY}/?from=inbox#passage`)).toStrictEqual({
      provider: "reintersect",
      kind: "story",
      identifier: "story_1",
      url: STORY,
    });
  });

  it.each([
    "https://app.reintersect.com/stories",
    "https://app.reintersect.com/stories/",
    `${STORY}/history`,
    "https://example.com/stories/story_1",
  ])("does not read %s as a story", (value) => {
    expect(parseReintersectReferenceUrl(value)).toBeUndefined();
  });

  it("reads a person and a circle from their bare pages", () => {
    expect(parseReintersectReferenceLocation(`${PERSON}/?tab=files`)).toStrictEqual({
      provider: "reintersect",
      kind: "person",
      identifier: "member_1",
      url: PERSON,
    });
    expect(parseReintersectReferenceLocation(`${CIRCLE}/`)).toStrictEqual({
      provider: "reintersect",
      kind: "circle",
      identifier: "eng",
      url: CIRCLE,
    });
  });

  it("leaves person and circle links to mentions when they are pasted or posted", () => {
    expect(parseReintersectReferenceUrl(PERSON)).toBeUndefined();
    expect(parseReintersectReferenceUrl(CIRCLE)).toBeUndefined();
    expect(parseReintersectReferenceLocation(PERSON)?.kind).toBe("person");
    expect(parseReintersectReferenceLocation(CIRCLE)?.kind).toBe("circle");
  });

  it("keeps a circle chat permalink a message", () => {
    expect(parseReintersectReferenceLocation(MESSAGE)?.kind).toBe("message");
  });

  it.each([
    `${PERSON}#message-message_1`,
    `${CIRCLE}#reply-reply_1`,
    `${CIRCLE}#chat-`,
    "https://app.reintersect.com/people/all",
    "https://app.reintersect.com/circles/all",
    "https://app.reintersect.com/people",
  ])("does not read %s as a person or a circle", (value) => {
    expect(parseReintersectReferenceLocation(value)).toBeUndefined();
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
  it.each([
    CONVERSATION,
    MESSAGE,
    `${CONVERSATION}#decision-dec_1`,
    "https://app.reintersect.com/agents/c",
    CALL,
    RECAP,
  ])("accepts the parsed target of %s", (value) => {
    expect(isTarget(parseReintersectReferenceUrl(value))).toBe(true);
  });

  it.each([STORY, PERSON, CIRCLE])("accepts the located target of %s", (value) => {
    expect(isTarget(parseReintersectReferenceLocation(value))).toBe(true);
  });

  it("rejects a story, person or circle target whose id disagrees with its url", () => {
    expect(
      isTarget({ provider: "reintersect", kind: "story", identifier: "story_2", url: STORY }),
    ).toBe(false);
    expect(
      isTarget({ provider: "reintersect", kind: "person", identifier: "member_2", url: PERSON }),
    ).toBe(false);
    expect(
      isTarget({ provider: "reintersect", kind: "circle", identifier: "design", url: CIRCLE }),
    ).toBe(false);
    expect(
      isTarget({ provider: "reintersect", kind: "circle", identifier: "member_1", url: PERSON }),
    ).toBe(false);
  });

  it("rejects a target whose ids disagree with its url", () => {
    expect(
      isTarget({ provider: "reintersect", kind: "message", identifier: "message_2", url: MESSAGE }),
    ).toBe(false);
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
    expect(
      isTarget({
        provider: "reintersect",
        kind: "call",
        identifier: "call_1",
        postId: "post_2",
        url: RECAP,
      }),
    ).toBe(false);
    expect(
      isTarget({
        provider: "reintersect",
        kind: "call",
        identifier: "call_2",
        postId: "post_1",
        url: CALL,
      }),
    ).toBe(false);
    expect(
      isTarget({
        provider: "reintersect",
        kind: "call",
        identifier: "call_1",
        postId: "post_1",
        url: `${RECAP}?source=citation&segment=3`,
      }),
    ).toBe(false);
    expect(
      isTarget({
        provider: "reintersect",
        kind: "call",
        identifier: "call_1",
        postId: "post_1",
        url: `${RECAP}?segment=3`,
      }),
    ).toBe(true);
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
        identifier: "message_1",
        url: MESSAGE,
        kind: "message",
        access: "full",
        circleId: "team_1",
        circleName: "Engineering",
        circleSlug: "eng",
        circleEmoji: null,
        authorMemberId: "member_1",
        authorName: "Ada",
        createdAt: "2026-09-01T00:00:00.000Z",
      }),
    ).toBe(true);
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
    expect(
      isDetails({
        ...base,
        identifier: "call_1",
        url: CALL,
        kind: "call",
        access: "full",
        postId: "post_1",
        circleId: "team_1",
      }),
    ).toBe(true);
  });

  it("accepts a story, a person and a circle with full access", () => {
    expect(
      isDetails({
        ...base,
        identifier: "story_1",
        url: STORY,
        kind: "story",
        access: "full",
        emoji: "🚀",
        phase: "doing",
        whereStands: "Pricing ships Friday.",
        lastActivityAt: "2026-09-01T00:00:00.000Z",
        dismissed: false,
        archived: true,
      }),
    ).toBe(true);
    expect(
      isDetails({
        ...base,
        identifier: "member_1",
        url: PERSON,
        kind: "person",
        access: "full",
        memberId: "member_1",
        subtitle: null,
      }),
    ).toBe(true);
    expect(
      isDetails({
        ...base,
        identifier: "eng",
        url: CIRCLE,
        kind: "circle",
        access: "full",
        circleId: "team_1",
        circleSlug: "eng",
        circleEmoji: null,
        visibility: "private",
        external: false,
      }),
    ).toBe(true);
  });

  it("accepts a restricted record without its fields", () => {
    expect(isDetails({ ...base, kind: "message", access: "restricted" })).toBe(true);
    expect(isDetails({ ...base, kind: "decision", access: "restricted" })).toBe(true);
    expect(isDetails({ ...base, kind: "call", access: "restricted" })).toBe(true);
    expect(isDetails({ ...base, kind: "story", access: "restricted" })).toBe(true);
    expect(isDetails({ ...base, kind: "person", access: "restricted" })).toBe(true);
    expect(isDetails({ ...base, kind: "circle", access: "restricted" })).toBe(true);
  });

  it("rejects a full record without its fields", () => {
    expect(isDetails({ ...base, kind: "post", access: "full" })).toBe(false);
    expect(isDetails({ ...base, kind: "call", access: "full", postId: "post_1" })).toBe(false);
    expect(isDetails({ ...base, kind: "story", access: "full", phase: "doing" })).toBe(false);
    expect(isDetails({ ...base, kind: "circle", access: "full", circleId: "team_1" })).toBe(false);
  });
});
