import type { SurfacePost } from "#circleChat/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { type ConversationSurfaceRowsOptions, conversationSurfaceRows } from "#circleChat/rows";
import { createUlid, decodeUlidTime } from "#ulid";

const CREATED_AT = new Date("2026-10-09T09:00:00.000Z");

const LATER = new Date("2026-10-09T09:05:00.000Z");

const post = (overrides: Partial<SurfacePost> = {}) => ({
  id: "launch-plan",
  teamId: "circle-1",
  createdAt: CREATED_AT,
  fromChat: false,
  appStreamId: null,
  promotedAt: null,
  ...overrides,
});

const CHAT_CIRCLE = { kind: "chat" as const, chatCapable: true };

const FEED_EVENT_ID = createUlid(CREATED_AT.getTime());

const rowsFor = (overrides: Partial<ConversationSurfaceRowsOptions> = {}) =>
  conversationSurfaceRows({
    post: post(),
    title: { titleText: "Ask @Fabia about pricing", titleSource: "person" },
    team: CHAT_CIRCLE,
    feedEventId: Option.some(FEED_EVENT_ID),
    participants: [],
    lastReplyAt: Option.none(),
    engaged: true,
    ...overrides,
  });

describe("conversationSurfaceRows", () => {
  it("writes a discussing card dated by its post, its participants and an anchor just before the feed event", () => {
    const rows = Option.getOrThrow(
      rowsFor({
        participants: [{ memberId: "member-1", messageCount: 1, lastMessageAt: CREATED_AT }],
      }),
    );
    const anchor = Option.getOrThrow(rows.anchor);

    expect(rows.card).toStrictEqual({
      id: "launch-plan",
      teamId: "circle-1",
      titleText: "Ask @Fabia about pricing",
      titleSource: "person",
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: CREATED_AT,
      engaged: true,
      lastMessageAt: CREATED_AT,
      createdAt: CREATED_AT,
    });
    expect(rows.members).toStrictEqual([
      {
        id: "launch-plan_member-1",
        teamId: "circle-1",
        postId: "launch-plan",
        memberId: "member-1",
        participant: true,
        messageCount: 1,
        lastMessageAt: CREATED_AT,
      },
    ]);
    expect(anchor).toMatchObject({
      teamId: "circle-1",
      kind: "conversation",
      postId: "launch-plan",
    });
    expect(decodeUlidTime(anchor.id)).toBe(CREATED_AT.getTime() - 1);
    expect(anchor.id < FEED_EVENT_ID).toBe(true);
  });

  it("anchors a conversation whose feed event sits at the ULID epoch on the event itself", () => {
    const epochEventId = createUlid(0);
    const rows = Option.getOrThrow(rowsFor({ feedEventId: Option.some(epochEventId) }));

    expect(Option.map(rows.anchor, ({ id }) => id)).toEqual(Option.some(epochEventId));
  });

  it("counts each participant once with their messages summed and their latest time", () => {
    const later = new Date("2026-10-09T10:00:00.000Z");
    const rows = Option.getOrThrow(
      rowsFor({
        participants: [
          { memberId: "member-1", messageCount: 1, lastMessageAt: CREATED_AT },
          { memberId: "member-2", messageCount: 2, lastMessageAt: LATER },
          { memberId: "member-1", messageCount: 3, lastMessageAt: later },
        ],
      }),
    );

    expect(
      rows.members.map(({ memberId, messageCount, lastMessageAt }) => ({
        memberId,
        messageCount,
        lastMessageAt,
      })),
    ).toStrictEqual([
      { memberId: "member-1", messageCount: 4, lastMessageAt: later },
      { memberId: "member-2", messageCount: 2, lastMessageAt: LATER },
    ]);
  });

  it("moves the last message time to the latest reply", () => {
    const replyAt = new Date("2026-10-09T11:00:00.000Z");
    const rows = Option.getOrThrow(rowsFor({ lastReplyAt: Option.some(replyAt) }));

    expect(rows.card.lastMessageAt).toStrictEqual(replyAt);
  });

  it.each([
    ["a conversation the chat made", { post: post({ fromChat: true }) }],
    ["a posts-only circle", { team: { kind: "posts" as const, chatCapable: true } }],
    [
      "a circle connected to a Discord forum",
      { team: { kind: "chat" as const, chatCapable: false } },
    ],
    ["a conversation with no feed event", { feedEventId: Option.none() }],
  ])("keeps the card but writes no anchor for %s", (_, overrides) => {
    const rows = Option.getOrThrow(rowsFor(overrides));

    expect(rows.card.id).toBe("launch-plan");
    expect(Option.isNone(rows.anchor)).toBe(true);
  });

  it("writes nothing for an app conversation nobody has promoted", () => {
    expect(Option.isNone(rowsFor({ post: post({ appStreamId: "stream-1" }) }))).toBe(true);
  });

  it("surfaces an app conversation once it is promoted", () => {
    const rows = rowsFor({ post: post({ appStreamId: "stream-1", promotedAt: LATER }) });

    expect(Option.isSome(rows)).toBe(true);
  });
});
