import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  testPostId,
} from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { backfillPostMentionEvents } from "#backfills/postMentionEvents";

const MENTIONED_AT = new Date("2025-01-02T03:04:05.000Z");

const contentWithPostMention = (postId: string) => ({
  type: "doc" as const,
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Related: " },
        {
          type: "mention",
          attrs: { id: postId, itemType: "post", text: "Launch retro" },
        },
      ],
    },
  ],
});

describe("post mention event backfill", () => {
  it.effect(
    "is idempotent and leaves existing conversation and circle-feed events untouched",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sourcePostId = testPostId(0);
        const sourceCommentId = createId();
        const inaccessiblePostId = createId();

        yield* db.teamMessageBoardPost.create({
          data: {
            id: inaccessiblePostId,
            title: contentWithPostMention(ALL_HANDS_LAUNCH_RETRO_POST_ID),
            content: { type: "doc", content: [] },
            teamId: FABIA_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const inaccessibleCountBefore = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: inaccessiblePostId },
            select: postCountsSelect,
          }),
        );

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: sourceCommentId,
            postId: sourcePostId,
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                ...contentWithPostMention(ALL_HANDS_LAUNCH_RETRO_POST_ID).content,
                ...contentWithPostMention(inaccessiblePostId).content,
              ],
            },
            createdAt: MENTIONED_AT,
            updatedAt: MENTIONED_AT,
          },
        });

        const replyEventsBefore = yield* db.teamMessageBoardPostEvent.findMany({
          where: { kind: "reply" },
          select: { id: true, rootPostId: true, parentId: true, sortPath: true, replyId: true },
          orderBy: { id: "asc" },
        });
        const circleFeedBefore = yield* db.teamMessageBoardEvent.findMany({
          select: { id: true, teamId: true, postId: true, sortPath: true, activitySortPath: true },
          orderBy: { id: "asc" },
        });

        const first = yield* backfillPostMentionEvents;
        const mentionEvent = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: {
            rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            kind: "postMentioned",
            sourcePostId,
          },
        });
        const eventCountAfterFirst = yield* db.teamMessageBoardPostEvent.count({
          where: { rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const targetAfterFirst = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            select: postCountsSelect,
          }),
        );

        const second = yield* backfillPostMentionEvents;
        const mentionEventsAfterSecond = yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            rootPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            kind: "postMentioned",
            sourcePostId,
          },
        });
        const targetAfterSecond = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            select: postCountsSelect,
          }),
        );
        const inaccessibleTargetAfter = postCounts(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: inaccessiblePostId },
            select: postCountsSelect,
          }),
        );
        const inaccessibleEvents = yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            rootPostId: inaccessiblePostId,
            kind: "postMentioned",
            sourcePostId,
          },
        });
        const replyEventsAfter = yield* db.teamMessageBoardPostEvent.findMany({
          where: { kind: "reply" },
          select: { id: true, rootPostId: true, parentId: true, sortPath: true, replyId: true },
          orderBy: { id: "asc" },
        });
        const circleFeedAfter = yield* db.teamMessageBoardEvent.findMany({
          select: { id: true, teamId: true, postId: true, sortPath: true, activitySortPath: true },
          orderBy: { id: "asc" },
        });

        expect(first.createdEvents).toBeGreaterThan(0);
        expect(mentionEvent.sourceCommentId).toBe(sourceCommentId);
        expect(mentionEvent.actorMemberId).toBe(BRUNO_MEMBER_ID);
        expect(mentionEvent.sortPath).toBe(mentionEvent.id);
        expect(decodeUlidTime(mentionEvent.id)).toBe(MENTIONED_AT.getTime());
        expect(targetAfterFirst.eventCount).toBe(eventCountAfterFirst);
        expect(second.createdEvents).toBe(0);
        expect(mentionEventsAfterSecond).toHaveLength(1);
        expect(targetAfterSecond.eventCount).toBe(targetAfterFirst.eventCount);
        expect(inaccessibleEvents).toEqual([]);
        expect(inaccessibleTargetAfter.eventCount).toBe(inaccessibleCountBefore.eventCount);
        expect(replyEventsAfter).toEqual(replyEventsBefore);
        expect(circleFeedAfter).toEqual(circleFeedBefore);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "skips app-authored mentions but keeps member replies under app conversations",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const target = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          select: { teamId: true },
        });
        const appStreamId = createId();
        const actorId = createId();
        const appPostId = createId();
        const memberCommentId = createId();
        const commentedAt = new Date(MENTIONED_AT.getTime() + 60_000);

        yield* db.appStream.create({
          data: { id: appStreamId, teamId: target.teamId, name: "Deploys" },
        });
        yield* db.actor.create({
          data: { id: actorId, kind: "app", appStreamId, personaKey: "default" },
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: appPostId,
            title: { type: "doc", content: [] },
            content: contentWithPostMention(ALL_HANDS_LAUNCH_RETRO_POST_ID),
            teamId: target.teamId,
            authorId: actorId,
            createdAt: MENTIONED_AT,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: memberCommentId,
            postId: appPostId,
            authorId: BRUNO_MEMBER_ID,
            content: contentWithPostMention(ALL_HANDS_LAUNCH_RETRO_POST_ID),
            createdAt: commentedAt,
            updatedAt: commentedAt,
          },
        });

        yield* backfillPostMentionEvents;

        const mentionEvents = yield* db.teamMessageBoardPostEvent.findMany({
          where: { kind: "postMentioned", sourcePostId: appPostId },
        });

        expect(mentionEvents).toHaveLength(1);
        expect(mentionEvents[0]?.sourceCommentId).toBe(memberCommentId);
        expect(mentionEvents[0]?.actorMemberId).toBe(BRUNO_MEMBER_ID);
        expect(decodeUlidTime(mentionEvents[0]?.id ?? "")).toBe(commentedAt.getTime());
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
