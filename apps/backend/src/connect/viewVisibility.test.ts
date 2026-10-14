import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  decisionVisible,
  visibleCallWhere,
  visibleChatMessageWhere,
  visibleDecisionWhere,
  visiblePostsWhere,
  visibleReplyFields,
  visibleStreamWhere,
} from "./viewVisibility";

const connect = { teamId: "team", until: Option.none<Date>(), publicPostId: Option.none<string>() };

const publicLink = { ...connect, publicPostId: Option.some("post") };

const decidedAt = new Date("2026-09-01T12:00:00.000Z");

const MIRRORED_AUTHOR = { kind: { notIn: ["app", "agent", "imported"] } };

const MIRRORED_MESSAGE = {
  internal: false,
  streamEntry: { isNot: null },
  author: MIRRORED_AUTHOR,
};

describe("connect view visibility", () => {
  it("keeps the Connect rules when there is no public post", () => {
    expect(visiblePostsWhere(connect)).not.toHaveProperty("AND");
    expect(visibleDecisionWhere(connect)).toStrictEqual({ crossable: true });
    expect(visibleCallWhere(connect)).not.toHaveProperty("AND");
    expect(
      decisionVisible({
        visibility: connect,
        decision: { crossable: false, createdAt: decidedAt },
      }),
    ).toBe(false);
  });

  it("restricts posts to the public post without replacing a caller's own id", () => {
    expect({ id: "other", ...visiblePostsWhere(publicLink) }).toMatchObject({
      id: "other",
      AND: [{ id: "post" }],
    });
  });

  it("drops the crossable gate for a public post but keeps the time bound", () => {
    const until = { ...publicLink, until: Option.some(new Date("2026-08-01T00:00:00.000Z")) };

    expect(visibleDecisionWhere(publicLink)).toStrictEqual({});
    expect(
      decisionVisible({
        visibility: publicLink,
        decision: { crossable: false, createdAt: decidedAt },
      }),
    ).toBe(true);
    expect(
      decisionVisible({ visibility: until, decision: { crossable: true, createdAt: decidedAt } }),
    ).toBe(false);
  });

  it("matches no calls for a public post", () => {
    expect({ id: { in: ["call"] }, ...visibleCallWhere(publicLink) }).toMatchObject({
      id: { in: ["call"] },
      AND: [{ id: { in: [] } }],
    });
  });

  it("shows a chat message only when the mirror carries it", () => {
    const ended = new Date("2026-08-01T00:00:00.000Z");

    expect(visibleChatMessageWhere(connect)).toStrictEqual({
      teamId: "team",
      ...MIRRORED_MESSAGE,
      OR: [{ postId: null }, { post: { is: { appStreamId: null } } }],
    });
    expect(visibleChatMessageWhere({ ...connect, until: Option.some(ended) })).toMatchObject({
      createdAt: { lte: ended },
    });
    expect(visibleChatMessageWhere(publicLink)).toMatchObject({ AND: [{ postId: "post" }] });
  });

  it("lets a conversation from chat through only with a mirrored message in it", () => {
    expect(visiblePostsWhere(connect)).toMatchObject({
      teamId: "team",
      appStreamId: null,
      mergedIntoPostId: null,
      OR: [
        { author: { kind: { notIn: ["app", "agent"] } } },
        { fromChat: true, comments: { some: MIRRORED_MESSAGE } },
      ],
    });
  });

  it("holds replies in a conversation from chat to the mirror's authors, for Connect only", () => {
    expect(visibleReplyFields(connect)).toMatchObject({
      internal: false,
      AND: [{ OR: [{ post: { is: { fromChat: false } } }, { author: MIRRORED_AUTHOR }] }],
    });
    expect(visibleReplyFields(publicLink)).not.toHaveProperty("AND");
  });

  it("narrows the stream to one conversation's messages and calls when asked", () => {
    const whole = visibleStreamWhere({ visibility: connect, conversationId: Option.none() });
    const one = visibleStreamWhere({ visibility: connect, conversationId: Option.some("post") });

    expect(whole.OR).toMatchObject([
      { kind: "message" },
      { kind: "conversation" },
      { kind: "call" },
    ]);
    expect(one.OR).toMatchObject([
      { kind: "message", message: { is: { postId: "post", ...MIRRORED_MESSAGE } } },
      { kind: "call", call: { is: { postId: "post", status: { not: "cancelled" } } } },
    ]);
  });
});
