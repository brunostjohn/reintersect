import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid, sortPathDepth } from "@reintersect/database/ulid";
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
    "relates only newer post activity from other circle members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const baselineId = deterministicUlid(Date.UTC(2030, 0, 1), "baseline");
        const otherActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "other");
        const selfActivityId = deterministicUlid(Date.UTC(2030, 0, 3), "self");

        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: otherActivityId,
              createdAt: new Date("2030-01-02T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
            {
              id: selfActivityId,
              createdAt: new Date("2030-01-03T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorMemberId: BRUNO_MEMBER_ID,
            },
          ],
        });

        const feed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              sort: "activity",
              afterActivityId: baselineId,
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: brunoCtx,
          }),
        );
        const discussion = feed.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID);

        expect(discussion?.post?.activity.map(({ id }) => id)).toEqual([otherActivityId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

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
    "circleFeed supports stable created and activity ordering",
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

        const createdFeed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: allHands.id, sort: "created", limit: 50, dir: "backward", start: null },
            ctx: brunoCtx,
          }),
        );

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { slug: "all-hands" } },
        });
        expect(createdFeed.length).toBe(Math.min(postCount, 50));
        expect(createdFeed.every(({ post }) => post != null)).toBe(true);

        const sortPaths = createdFeed.map(({ sortPath }) => sortPath);
        expect([...sortPaths].sort().reverse()).toEqual(sortPaths);

        const oldestCreatedEvent = createdFeed.at(-1);
        expect(oldestCreatedEvent).toBeDefined();
        if (oldestCreatedEvent === undefined) return;

        const futureActivityId = deterministicUlid(Date.UTC(2030, 0, 1), oldestCreatedEvent.id);
        yield* db.teamMessageBoardEvent.update({
          where: { id: oldestCreatedEvent.id },
          data: { activitySortPath: futureActivityId },
        });
        const activityFeed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: allHands.id,
              sort: "activity",
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: brunoCtx,
          }),
        );

        expect(activityFeed[0]?.id).toBe(oldestCreatedEvent.id);
        const activitySortPaths = activityFeed.map(({ activitySortPath }) => activitySortPath);
        expect([...activitySortPaths].sort().reverse()).toEqual(activitySortPaths);

        const [activityHead] = activityFeed;
        expect(activityHead).toBeDefined();
        if (activityHead === undefined) return;

        const nextActivityPage = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: allHands.id,
              sort: "activity",
              limit: 1,
              dir: "backward",
              start: {
                id: activityHead.id,
                activitySortPath: activityHead.activitySortPath ?? undefined,
              },
            },
            ctx: brunoCtx,
          }),
        );
        expect(nextActivityPage[0]?.id).not.toBe(activityHead.id);

        const createdFeedAfterActivity = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: allHands.id, sort: "created", limit: 50, dir: "backward", start: null },
            ctx: brunoCtx,
          }),
        );
        expect(createdFeedAfterActivity.map(({ id }) => id)).toEqual(
          createdFeed.map(({ id }) => id),
        );

        const denied = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: brunoOnly.id,
              sort: "activity",
              limit: 50,
              dir: "backward",
              start: null,
            },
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

  it.effect(
    "returns mention events only when the viewer can access the source post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const visibleId = deterministicUlid(Date.UTC(2030, 0, 4), "mention-visible");
        const hiddenId = deterministicUlid(Date.UTC(2030, 0, 5), "mention-hidden");

        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: visibleId,
              kind: "postMentioned",
              rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
              sortPath: visibleId,
              sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              sourceCommentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
            {
              id: hiddenId,
              kind: "postMentioned",
              rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
              sortPath: hiddenId,
              sourcePostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
          ],
        });

        const brunoEvents = yield* queryConversation(brunoCtx, 500);
        const brunoVisible = brunoEvents.find(({ id }) => id === visibleId);
        const brunoReplies = brunoEvents.filter(({ kind }) => kind === "reply");

        expect(brunoVisible?.sourcePost?.id).toBe(ALL_HANDS_LAUNCH_RETRO_POST_ID);
        expect(brunoVisible?.sourcePost?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(brunoVisible?.sourceComment?.id).toBe(ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        expect(brunoVisible?.sourceComment?.author?.user?.id).toBeDefined();
        expect(brunoVisible?.actorMember?.id).toBe(FABIA_MEMBER_ID);
        expect(brunoEvents.find(({ id }) => id === hiddenId)).toBeUndefined();
        expect(brunoReplies.length).toBeGreaterThan(0);

        const fabiaCtx = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };
        const fabiaEvents = yield* queryConversation(fabiaCtx, 500);

        expect(fabiaEvents.find(({ id }) => id === hiddenId)?.sourcePost?.id).toBe(
          FABIA_ONLY_MENTION_VISUAL_POST_ID,
        );

        const deniedById = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              id: hiddenId,
            },
            ctx: brunoCtx,
          }),
        );

        expect(deniedById).toBeUndefined();

        const sourcePost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          select: { teamId: true },
        });

        expect(sourcePost.teamId).not.toBe(ALL_HANDS_TEAM_ID);

        yield* db.teamMember.updateMany({
          where: { teamId: sourcePost.teamId, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const afterRevocation = yield* queryConversation(fabiaCtx, 500);

        expect(afterRevocation.find(({ id }) => id === hiddenId)).toBeUndefined();
        expect(afterRevocation.find(({ id }) => id === visibleId)).toBeDefined();
        expect(afterRevocation.filter(({ kind }) => kind === "reply")).toEqual(
          fabiaEvents.filter(({ kind }) => kind === "reply"),
        );

        const mentionPageArgs = {
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          dir: "forward" as const,
          limit: 1,
          start: { id: visibleId, sortPath: visibleId },
        };
        const afterMention = yield* runZQL(
          eventQueries.conversationEvents.fn({ args: mentionPageArgs, ctx: fabiaCtx }),
        );
        const afterMentionCursors = yield* runZQL(
          eventQueries.conversationEventCursors.fn({ args: mentionPageArgs, ctx: fabiaCtx }),
        );
        const revokedById = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              id: hiddenId,
            },
            ctx: fabiaCtx,
          }),
        );

        expect(afterMention).toEqual([]);
        expect(afterMentionCursors).toEqual([]);
        expect(revokedById).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
