import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { sortPathDepth } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { eventQueries } from "#queries/events";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const queryConversation = (ctx: typeof brunoCtx, limit: number) =>
  runZQL(
    eventQueries.conversationEvents.fn({
      args: {
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        limit,
        dir: "forward",
        start: null,
      },
      ctx,
    }),
  );

describe("events.conversationEvents", () => {
  it.effect(
    "returns a DFS-ordered flat list where children directly follow their parent",
    () =>
      Effect.gen(function* () {
        const events = yield* queryConversation(brunoCtx, 500);

        expect(events.length).toBeGreaterThan(100);
        expect(events.every(({ rootPostId }) => rootPostId === ALL_HANDS_DISCUSSION_POST_ID)).toBe(
          true,
        );

        const sortPaths = events.map(({ sortPath }) => sortPath);
        expect([...sortPaths].sort()).toEqual(sortPaths);

        for (const [index, event] of events.entries()) {
          expect(event.reply).not.toBeNull();

          if (event.parentId !== null) {
            expect(sortPathDepth(event.sortPath)).toBeGreaterThanOrEqual(1);
            const parentIndex = events.findIndex(({ id }) => id === event.parentId);
            expect(parentIndex).toBeGreaterThanOrEqual(0);
            expect(parentIndex).toBeLessThan(index);
            const parentPath = events[parentIndex]?.sortPath ?? "";
            const between = events.slice(parentIndex + 1, index);
            expect(between.every(({ sortPath }) => sortPath.startsWith(parentPath))).toBe(true);
          }
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "a truncated page never contains a child without its parent",
    () =>
      Effect.gen(function* () {
        const page = yield* queryConversation(brunoCtx, 25);

        expect(page).toHaveLength(25);
        const ids = new Set(page.map(({ id }) => id));
        for (const event of page) {
          if (event.parentId !== null) {
            expect(ids.has(event.parentId)).toBe(true);
          }
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "denies access to conversations outside the requester's circles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.deleteMany({
          where: { member: { id: FABIA_MEMBER_ID } },
        });

        const events = yield* queryConversation(
          { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          10,
        );

        expect(events).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "circleFeed returns one event per post ordered by sortPath",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const allHands = yield* db.team.findFirstOrThrow({
          where: { slug: "all-hands" },
          select: { id: true },
        });
        const brunoOnly = yield* db.team.findFirstOrThrow({
          where: { slug: "bruno-only" },
          select: { id: true },
        });

        const feed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: allHands.id, limit: 50, dir: "backward", start: null },
            ctx: brunoCtx,
          }),
        );

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { slug: "all-hands" } },
        });
        expect(feed.length).toBe(Math.min(postCount, 50));
        expect(feed.every(({ post }) => post != null)).toBe(true);

        const sortPaths = feed.map(({ sortPath }) => sortPath);
        expect([...sortPaths].sort().reverse()).toEqual(sortPaths);

        const denied = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: brunoOnly.id, limit: 50, dir: "backward", start: null },
            ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          }),
        );
        expect(denied).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "conversationEventById resolves a single event with its reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const someEvent = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { rootPostId: ALL_HANDS_DISCUSSION_POST_ID },
          select: { id: true, replyId: true },
        });

        const args = {
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          id: someEvent.id,
        };

        const event = yield* runZQL(eventQueries.conversationEventById.fn({ args, ctx: brunoCtx }));

        expect(event?.id).toBe(someEvent.id);
        expect(event?.reply?.id).toBe(someEvent.replyId);

        yield* db.teamMember.deleteMany({ where: { member: { id: FABIA_MEMBER_ID } } });

        const denied = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args,
            ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          }),
        );

        expect(denied).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
