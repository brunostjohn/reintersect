import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runMutator,
  runZQL,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { postClientMutators } from "#mutations/index";
import { eventQueries } from "#queries/events";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const feedPostIds = runZQL(
  eventQueries.circleFeed.fn({
    args: { teamId: ALL_HANDS_TEAM_ID, sort: "activity", limit: 200, dir: "backward", start: null },
    ctx: brunoCtx,
  }),
).pipe(Effect.map((events) => events.map(({ postId }) => postId)));

describe("[zero.client] post.promote", () => {
  it.effect(
    "moves an app conversation into the circle feed once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date("2030-01-01T00:05:00.000Z"),
        });
        const teamBefore = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const feedBefore = yield* feedPostIds;
        const createdAt = Date.now();
        const eventId = createUlid(createdAt);
        const subscriberId = createId();

        yield* runMutator(postClientMutators.promote, {
          args: { postId, eventId, createdAt, subscriberId },
          ctx: fabiaCtx,
        });
        yield* runMutator(postClientMutators.promote, {
          args: {
            postId,
            eventId: createUlid(createdAt + 1),
            createdAt: createdAt + 1,
            subscriberId: createId(),
          },
          ctx: brunoCtx,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const feedEvents = yield* db.teamMessageBoardEvent.findMany({ where: { postId } });
        const activity = yield* db.teamMessageBoardActivity.findMany({ where: { postId } });
        const follow = yield* db.teamMessageBoardPostSubscriber.findMany({ where: { postId } });
        const teamAfter = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const feedAfter = yield* feedPostIds;

        expect(feedBefore).not.toContain(postId);
        expect(feedAfter).toContain(postId);
        expect(post).toMatchObject({
          promotedAt: new Date(createdAt),
          promotedByMemberId: FABIA_MEMBER_ID,
        });
        expect(feedEvents).toMatchObject([
          { id: eventId, teamId: ALL_HANDS_TEAM_ID, sortPath: eventId, activitySortPath: eventId },
        ]);
        expect(activity).toMatchObject([{ id: eventId, actorId: FABIA_MEMBER_ID, replyId: null }]);
        expect(follow).toMatchObject([
          { id: subscriberId, teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
        ]);
        expect(teamAfter).toMatchObject({
          postCount: teamBefore.postCount + 1,
          eventCount: teamBefore.eventCount + 1,
          latestActivityId: eventId,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves member conversations untouched",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const teamBefore = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const createdAt = Date.now();

        const result = yield* runMutator(postClientMutators.promote, {
          args: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            eventId: createUlid(createdAt),
            createdAt,
            subscriberId: createId(),
          },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const teamAfter = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(post.promotedAt).toBeNull();
        expect(teamAfter).toMatchObject({
          postCount: teamBefore.postCount,
          eventCount: teamBefore.eventCount,
          latestActivityId: teamBefore.latestActivityId,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects callers outside the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: FRENS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: new Date("2030-01-01T00:05:00.000Z"),
        });
        const createdAt = Date.now();

        const result = yield* runMutator(postClientMutators.promote, {
          args: { postId, eventId: createUlid(createdAt), createdAt, subscriberId: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(post.promotedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
