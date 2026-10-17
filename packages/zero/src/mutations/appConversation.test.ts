import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runTransaction,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { appConversationClientMutators } from "#mutations/index";

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedConversation = Effect.fn("test.seedEngageConversation")(function* (
  teamId: string = ALL_HANDS_TEAM_ID,
) {
  const appStreamId = yield* seedAppStream({ teamId });

  return yield* seedAppConversation({
    teamId,
    appStreamId,
    lastAppActivityAt: new Date(Date.now() - 60_000),
  });
});

describe("[zero.client] appConversation.engage", () => {
  it.effect(
    "marks an unpromoted app conversation engaged without promoting it or writing activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation();
        const teamBefore = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        const result = yield* runTransaction(
          appConversationClientMutators.engage.effect({
            args: { postId, signal: "dwell" },
            ctx: FABIA_CTX,
          }),
        );
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const feedEvents = yield* db.teamMessageBoardEvent.count({ where: { postId } });
        const activities = yield* db.teamMessageBoardActivity.count({ where: { postId } });
        const teamAfter = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(result).toStrictEqual({ teamId: ALL_HANDS_TEAM_ID, changed: true, signal: "dwell" });
        expect(post.engagedAt).toBeInstanceOf(Date);
        expect(post).toMatchObject({ promotedAt: null, promotedByMemberId: null });
        expect({ feedEvents, activities }).toStrictEqual({ feedEvents: 0, activities: 0 });
        expect(teamAfter).toMatchObject({
          postCount: teamBefore.postCount,
          eventCount: teamBefore.eventCount,
          latestActivityId: teamBefore.latestActivityId,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves an already engaged conversation untouched",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation();

        yield* runTransaction(
          appConversationClientMutators.engage.effect({
            args: { postId, signal: "copy_link" },
            ctx: FABIA_CTX,
          }),
        );

        const first = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const second = yield* runTransaction(
          appConversationClientMutators.engage.effect({
            args: { postId, signal: "dwell" },
            ctx: FABIA_CTX,
          }),
        );
        const after = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(second).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          changed: false,
          signal: "dwell",
        });
        expect(after.engagedAt).toStrictEqual(first.engagedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a caller outside the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation(FRENS_TEAM_ID);

        const result = yield* runTransaction(
          appConversationClientMutators.engage.effect({
            args: { postId, signal: "dwell" },
            ctx: FABIA_CTX,
          }),
        ).pipe(Effect.exit);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(post.engagedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "treats an ordinary post as a no-op",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, appStreamId: null },
        });

        const result = yield* runTransaction(
          appConversationClientMutators.engage.effect({
            args: { postId: post.id, signal: "reaction" },
            ctx: FABIA_CTX,
          }),
        );
        const after = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: post.id } });

        expect(result).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          changed: false,
          signal: "reaction",
        });
        expect(after.engagedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
