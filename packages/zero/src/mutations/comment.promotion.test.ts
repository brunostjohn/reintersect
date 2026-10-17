import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import {
  createAllDbsLayer,
  runMutator,
  runZQL,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { commentClientMutators, postClientMutators } from "#mutations/index";
import { circleQueries } from "#queries/circles";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

describe("[zero.client] comment.create on an app conversation", () => {
  it.effect(
    "promotes an unpromoted app conversation with the reply's event id",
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
        const reader = {
          memberId: BRUNO_MEMBER_ID,
          userId: BRUNO_USER_ID,
          orgId: REINTERSECT_ORG_ID,
        };
        const circleActivity = runZQL(
          circleQueries.unseenActivityByPost.fn({
            args: { teamId: ALL_HANDS_TEAM_ID },
            ctx: reader,
          }),
        );
        expect((yield* circleActivity).find((row) => row.postId === postId)).toBeUndefined();
        const reply = (createdAt: number, eventId: string) =>
          runMutator(commentClientMutators.create, {
            args: {
              content: validParagraphContent,
              postId,
              id: createId(),
              createdAt,
              eventId,
              threadSubscriberId: createId(),
              postSubscriberId: createId(),
            },
            ctx: fabiaCtx,
          });
        const firstAt = Date.now();
        const firstEventId = createUlid(firstAt);
        const secondEventId = createUlid(firstAt + 1000);

        yield* reply(firstAt, firstEventId);
        yield* reply(firstAt + 1000, secondEventId);

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const feedEvents = yield* db.teamMessageBoardEvent.findMany({ where: { postId } });
        const teamAfter = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(post).toMatchObject({
          promotedAt: new Date(firstAt),
          promotedByMemberId: FABIA_MEMBER_ID,
        });
        expect(counts.commentCount).toBe(2);
        expect(feedEvents).toMatchObject([
          { id: firstEventId, sortPath: firstEventId, activitySortPath: secondEventId },
        ]);
        expect(teamAfter).toMatchObject({
          postCount: teamBefore.postCount + 1,
          eventCount: teamBefore.eventCount + 1,
          latestActivityId: secondEventId,
        });

        const promotedActivity = (yield* circleActivity).find((row) => row.postId === postId);
        expect(promotedActivity).toMatchObject({
          postId,
          activity: { id: secondEventId, actorId: FABIA_MEMBER_ID },
        });
        yield* runMutator(postClientMutators.clearUnreadActivity, {
          args: { id: createId(), postId, throughActivityId: secondEventId },
          ctx: reader,
        });
        expect(
          (yield* circleActivity).find((row) => row.postId === postId)?.subscribers,
        ).toMatchObject({ lastSeenActivityId: secondEventId, hasUnreadActivity: false });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
