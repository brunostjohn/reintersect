import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { loadReplyHintContext } from "./replyHintContext";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const testLayer = createAllDbsLayer({ seed: true });
const TARGET_AT = new Date("2026-10-16T10:00:00Z");

describe("loadReplyHintContext", () => {
  it.effect("includes the opener, conversation, nearby chat and an older reply target", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMessageBoardPost.create({
        data: {
          id: "hint-context-conversation",
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          title: doc("Circle navigation"),
          content: doc("Keep the circle conversation button, not the Agents button."),
        },
      });
      yield* db.teamMessageBoardPostComment.createMany({
        data: [
          {
            id: "hint-context-parent",
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date("2026-10-01"),
            content: doc("The circle conversation button is missing."),
          },
          {
            id: "hint-context-filed",
            postId: "hint-context-conversation",
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date("2026-10-02"),
            content: doc("This is about circles, not Agents."),
          },
          ...Array.from({ length: 15 }, (_, index) => ({
            id: `hint-context-nearby-${index}`,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date(TARGET_AT.getTime() - (15 - index) * 1000),
            content: doc(`Nearby message ${index}`),
          })),
          {
            id: "hint-context-internal",
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date(TARGET_AT.getTime() - 500),
            content: doc("INTERNAL_ONLY"),
            internal: true,
          },
          {
            id: "hint-context-future",
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date(TARGET_AT.getTime() + 1000),
            content: doc("FUTURE_MESSAGE"),
          },
        ],
      });
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "hint-context-target",
          teamId: ALL_HANDS_TEAM_ID,
          postId: "hint-context-conversation",
          authorId: BRUNO_MEMBER_ID,
          replyToMessageId: "hint-context-parent",
          createdAt: TARGET_AT,
          content: doc("Did it go?"),
        },
      });

      const context = yield* loadReplyHintContext({
        replyId: "hint-context-target",
        teamId: ALL_HANDS_TEAM_ID,
      });

      expect(context.text).toContain("Circle navigation");
      expect(context.text).toContain("Replying to:");
      expect(context.text).toContain("The circle conversation button is missing.");
      expect(context.text).toContain("This is about circles, not Agents.");
      expect(context.text).toContain("Nearby message 14");
      expect(context.text).not.toContain("Nearby message 0\n");
      expect(context.text).not.toContain("INTERNAL_ONLY");
      expect(context.text).not.toContain("FUTURE_MESSAGE");
      expect(context.text).not.toContain("Did it go?");
      expect(context.searchText).toContain("The circle conversation button is missing.");
      expect(context.searchText.length).toBeLessThanOrEqual(2000);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the latest subject when older messages exhaust the retrieval budget", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMessageBoardPost.create({
        data: {
          id: "hint-context-long-conversation",
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          title: doc(`Conversation title ${"navigation ".repeat(100)}`),
          content: doc("A long-running conversation."),
        },
      });
      yield* db.teamMessageBoardPostComment.createMany({
        data: [
          ...["inline", "thread"].map((kind) => ({
            id: `hint-context-long-${kind}-parent`,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date("2026-10-01"),
            content: doc(`${kind} reply target ${"parent ".repeat(100)}`),
          })),
          ...Array.from({ length: 3 }, (_, index) => ({
            id: `hint-context-long-earlier-${index}`,
            postId: "hint-context-long-conversation",
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date(TARGET_AT.getTime() - (4 - index) * 1000),
            content: doc(`Older message ${"unrelated ".repeat(100)}`),
          })),
          {
            id: "hint-context-latest-subject",
            postId: "hint-context-long-conversation",
            authorId: BRUNO_MEMBER_ID,
            createdAt: new Date(TARGET_AT.getTime() - 1000),
            content: doc("The digest window settings changed."),
          },
        ],
      });
      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "hint-context-long-target",
          teamId: ALL_HANDS_TEAM_ID,
          postId: "hint-context-long-conversation",
          authorId: BRUNO_MEMBER_ID,
          replyToMessageId: "hint-context-long-inline-parent",
          repliesToId: "hint-context-long-thread-parent",
          createdAt: TARGET_AT,
          content: doc("How long?"),
        },
      });

      const context = yield* loadReplyHintContext({
        replyId: "hint-context-long-target",
        teamId: ALL_HANDS_TEAM_ID,
      });

      expect(context.searchText).toContain("Conversation title");
      expect(context.searchText).toContain("inline reply target");
      expect(context.searchText).toContain("thread reply target");
      expect(context.searchText).toContain("The digest window settings changed.");
      expect(context.searchText.length).toBeLessThanOrEqual(2000);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does not load a target from another circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: "hint-context-other-circle",
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          content: doc("PRIVATE_CIRCLE_MESSAGE"),
        },
      });

      expect(
        yield* loadReplyHintContext({
          replyId: "hint-context-other-circle",
          teamId: "different-circle",
        }),
      ).toEqual({ text: "", searchText: "" });
    }).pipe(Effect.provide(testLayer)),
  );
});
