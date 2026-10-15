import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import {
  PUBLIC_RECENT_ACTIVITY_KINDS,
  RECENT_ACTIVITY_KINDS,
  type RecentActivityEntry,
  RecentActivityEntryJson,
} from "./schema";

const ENTRIES: ReadonlyArray<RecentActivityEntry> = [
  { kind: "postCreated", postId: "post-1", at: 1 },
  { kind: "postEdited", postId: "post-1", at: 2 },
  { kind: "postViewed", postId: "post-1", at: 3 },
  { kind: "replyCreated", replyId: "reply-1", postId: "post-1", parentReplyId: "reply-0", at: 4 },
  { kind: "replyEdited", replyId: "reply-1", at: 5 },
  { kind: "reactionGiven", target: { type: "dm", id: "message-1" }, emoji: "👍", at: 6 },
  { kind: "dmSent", messageId: "message-1", toMemberId: "member-2", at: 7 },
  { kind: "dmViewed", memberId: "member-2", at: 8 },
  { kind: "agentConversationViewed", conversationId: "conversation-1", at: 9 },
  { kind: "chatMessageSent", messageId: "message-2", teamId: "team-1", postId: null, at: 10 },
  { kind: "chatMessageSent", messageId: "message-3", teamId: "team-1", postId: "post-1", at: 11 },
  { kind: "chatMessageEdited", messageId: "message-2", teamId: "team-1", at: 12 },
  { kind: "circleViewed", teamId: "team-1", view: "board", at: 13 },
  { kind: "circleViewed", teamId: "team-1", view: "files", at: 14 },
];

describe("recent activity schema", () => {
  it.effect("round-trips every kind through JSON", () =>
    Effect.gen(function* () {
      const encoded = yield* Effect.forEach(ENTRIES, (entry) =>
        Schema.encode(RecentActivityEntryJson)(entry),
      );
      const decoded = yield* Effect.forEach(encoded, (value) =>
        Schema.decode(RecentActivityEntryJson)(value),
      );

      expect(decoded).toStrictEqual(ENTRIES);
      expect(new Set(ENTRIES.map(({ kind }) => kind))).toStrictEqual(
        new Set(RECENT_ACTIVITY_KINDS),
      );
    }),
  );

  it("rejects a foreign kind and malformed JSON", () => {
    const decode = Schema.decodeOption(RecentActivityEntryJson);

    expect(decode(JSON.stringify({ kind: "somethingElse", at: 1 }))).toStrictEqual(Option.none());
    expect(decode("{not json")).toStrictEqual(Option.none());
    expect(decode(JSON.stringify({ kind: "postViewed", postId: "post-1" }))).toStrictEqual(
      Option.none(),
    );
    expect(
      decode(JSON.stringify({ kind: "circleViewed", teamId: "team-1", view: "inbox", at: 1 })),
    ).toStrictEqual(Option.none());
    expect(
      decode(
        JSON.stringify({
          kind: "chatMessageSent",
          messageId: "message-1",
          teamId: "team-1",
          at: 1,
        }),
      ),
    ).toStrictEqual(Option.none());
  });

  it("still decodes entries stored before the chat kinds existed", () => {
    const decode = Schema.decodeOption(RecentActivityEntryJson);
    const stored = { kind: "replyCreated", replyId: "reply-1", postId: "post-1", at: 4 };

    expect(decode(JSON.stringify(stored))).toStrictEqual(Option.some(stored));
  });

  it("keeps every chat kind public and agent conversation views private", () => {
    expect(PUBLIC_RECENT_ACTIVITY_KINDS).toEqual(
      expect.arrayContaining(["chatMessageSent", "chatMessageEdited", "circleViewed"]),
    );
    expect(PUBLIC_RECENT_ACTIVITY_KINDS).not.toContain("agentConversationViewed");
  });
});
