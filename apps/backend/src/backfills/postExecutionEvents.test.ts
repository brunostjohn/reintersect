import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { backfillPostExecutionEvents } from "#backfills/postExecutionEvents";

const CREATED_AT = new Date("2026-08-29T12:00:00.000Z");

const readCounts = Effect.fn("test.readCounts")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: postId },
    select: postCountsSelect,
  });

  return postCounts(post);
});

describe("post execution event backfill", () => {
  it.effect(
    "previews and backfills retained Execute runs once without replaying post activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: { type: "doc", content: [] },
            content: { type: "doc", content: [] },
            counts: { create: { eventCount: 1 } },
          },
        });
        const countsBefore = yield* readCounts(post.id);
        const liveId = createId();
        const historicalId = createId();
        const deletedId = createId();
        const common = {
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          initiatedFromPostId: post.id,
          purpose: "execute" as const,
          createdAt: CREATED_AT,
        };
        yield* db.memberAgentConversation.createMany({
          data: [
            { ...common, id: liveId },
            { ...common, id: historicalId },
            { ...common, id: deletedId, deletedAt: new Date() },
          ],
        });
        yield* db.memberAgentConversation.createMany({
          data: [
            { ...common, id: createId(), purpose: "chat" },
            { ...common, id: createId(), parentId: historicalId },
            { ...common, id: createId(), copiedFromId: historicalId },
            { ...common, id: createId(), initiatedFromPostId: null },
          ],
        });
        const liveEvent = yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: createUlid(CREATED_AT.getTime()),
            kind: "agentExecutionStarted",
            rootPostId: post.id,
            sortPath: createUlid(CREATED_AT.getTime()),
            agentConversationId: liveId,
            actorMemberId: BRUNO_MEMBER_ID,
          },
        });
        const activityBefore = yield* db.teamMessageBoardActivity.findMany({
          orderBy: { id: "asc" },
        });
        const feedBefore = yield* db.teamMessageBoardEvent.findMany({ orderBy: { id: "asc" } });
        const subscribersBefore = yield* db.teamMessageBoardPostSubscriber.findMany({
          orderBy: { id: "asc" },
        });

        expect(yield* backfillPostExecutionEvents({ apply: false })).toMatchObject({
          missingEvents: 2,
          createdEvents: 0,
        });
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: post.id } }),
        ).toEqual(post);
        expect(yield* readCounts(post.id)).toEqual(countsBefore);
        expect(
          yield* db.teamMessageBoardPostEvent.findMany({ where: { rootPostId: post.id } }),
        ).toEqual([liveEvent]);

        expect(yield* backfillPostExecutionEvents({ apply: true })).toMatchObject({
          missingEvents: 2,
          createdEvents: 2,
        });
        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { rootPostId: post.id },
          orderBy: { id: "asc" },
        });
        expect(events).toHaveLength(3);
        expect(events.find(({ agentConversationId }) => agentConversationId === liveId)).toEqual(
          liveEvent,
        );
        for (const runId of [historicalId, deletedId]) {
          const event = yield* Option.fromNullable(
            events.find(({ agentConversationId }) => agentConversationId === runId),
          );
          expect(event).toMatchObject({
            kind: "agentExecutionStarted",
            rootPostId: post.id,
            actorMemberId: BRUNO_MEMBER_ID,
            parentId: null,
            replyId: null,
          });
          expect(decodeUlidTime(event.id)).toBe(CREATED_AT.getTime());
          expect(event.sortPath).toBe(event.id);
        }

        const postAfter = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: post.id },
        });
        const countsAfter = yield* readCounts(post.id);
        expect(countsAfter.eventCount).toBe(3);
        expect(countsAfter.commentCount).toBe(countsBefore.commentCount);
        expect(yield* backfillPostExecutionEvents({ apply: true })).toMatchObject({
          missingEvents: 0,
          createdEvents: 0,
        });
        expect(
          yield* db.teamMessageBoardPostEvent.findMany({
            where: { rootPostId: post.id },
            orderBy: { id: "asc" },
          }),
        ).toEqual(events);
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: post.id } }),
        ).toEqual(postAfter);
        expect(yield* readCounts(post.id)).toEqual(countsAfter);
        expect(yield* db.teamMessageBoardActivity.findMany({ orderBy: { id: "asc" } })).toEqual(
          activityBefore,
        );
        expect(yield* db.teamMessageBoardEvent.findMany({ orderBy: { id: "asc" } })).toEqual(
          feedBefore,
        );
        expect(
          yield* db.teamMessageBoardPostSubscriber.findMany({ orderBy: { id: "asc" } }),
        ).toEqual(subscribersBefore);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "continues past a full post batch",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const posts = Array.makeBy(101, () => ({
          id: createId(),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          title: { type: "doc", content: [] },
          content: { type: "doc", content: [] },
        }));
        yield* db.teamMessageBoardPost.createMany({ data: posts });
        yield* db.memberAgentConversation.createMany({
          data: Array.map(posts, ({ id }) => ({
            id: createId(),
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            initiatedFromPostId: id,
            purpose: "execute" as const,
            createdAt: CREATED_AT,
          })),
        });

        expect(yield* backfillPostExecutionEvents({ apply: true })).toEqual({
          apply: true,
          scannedPosts: 101,
          missingEvents: 101,
          createdEvents: 101,
        });
        expect(
          yield* db.teamMessageBoardPost.count({
            where: {
              id: { in: Array.map(posts, ({ id }) => id) },
              counts: { is: { eventCount: 1 } },
            },
          }),
        ).toBe(101);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
