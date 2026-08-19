import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ACTIVE_DECISION_RUN_STATUSES } from "@reintersect/decisions/runStatus";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import {
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  decisionClientMutators,
} from "#mutations/index";

const austinCtx = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const movePostToAnotherActiveRun = Effect.fn("decision.test.movePostToAnotherActiveRun")(function* (
  runId: string,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: runId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      status: "queued",
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
    data: { latestDecisionRunId: runId },
  });
});

describe("[zero.client] decision.decide", () => {
  it.effect(
    "creates a queued run and points the post at it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionRunId = createId();

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(post.latestDecisionRunId).toBe(decisionRunId);

        const run = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: decisionRunId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(run).toMatchObject({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          requestedByMemberId: AUSTIN_MEMBER_ID,
          status: "queued",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "accepts an anchor reply that belongs to the post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const anchorId = createId();
        const decisionRunId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: anchorId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            anchorReplyId: anchorId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const run = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: decisionRunId } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(run.status).toBe("queued");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an anchor reply from another post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const foreignAnchorId = createId();
        const decisionRunId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: foreignAnchorId,
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            anchorReplyId: foreignAnchorId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new DecisionAnchorReplyNotFoundError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              anchorReplyId: foreignAnchorId,
            }),
          ),
        );
        expect(
          yield* db.teamMessageBoardPostDecisionRun.findUnique({ where: { id: decisionRunId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "supersedes a still-active run when the same post is resolved again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const firstRunId = createId();
        const secondRunId = createId();

        yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: firstRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: secondRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const firstRun = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: firstRunId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const post = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(firstRun.status).toBe("superseded");
        expect(firstRun.completedAt).not.toBeNull();
        expect(post.latestDecisionRunId).toBe(secondRunId);
        expect(
          yield* db.teamMessageBoardPostDecisionRun.count({
            where: {
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              status: { in: [...ACTIVE_DECISION_RUN_STATUSES] },
            },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "supersedes the active run and anchors the replacement on the new reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const firstRunId = createId();
        const secondRunId = createId();
        const anchorId = createId();

        yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: firstRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: anchorId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            content: validParagraphContent,
            authorId: AUSTIN_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: secondRunId,
            anchorReplyId: anchorId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const supersededRun = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: firstRunId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(supersededRun.status).toBe("superseded");
        expect(supersededRun.completedAt).not.toBeNull();

        const replacementRun = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: secondRunId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(replacementRun.status).toBe("queued");

        const post = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(post.latestDecisionRunId).toBe(secondRunId);
        expect(
          yield* db.teamMessageBoardPostDecisionRun.count({
            where: {
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              status: { in: [...ACTIVE_DECISION_RUN_STATUSES] },
            },
          }),
        ).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "supersedes the run the post points at rather than an earlier one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const abandonedRunId = createId();
        const pointedRunId = createId();
        const decisionRunId = createId();

        yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: abandonedRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        });
        yield* movePostToAnotherActiveRun(pointedRunId);

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const pointedRun = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: pointedRunId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const abandonedRun = yield* db.teamMessageBoardPostDecisionRun
          .findUnique({ where: { id: abandonedRunId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const post = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(pointedRun.status).toBe("superseded");
        expect(pointedRun.completedAt).not.toBeNull();
        expect(abandonedRun.status).toBe("queued");
        expect(post.latestDecisionRunId).toBe(decisionRunId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "allows a new run once the latest run is terminal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const firstRunId = createId();
        const secondRunId = createId();

        yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: firstRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        });
        yield* db.teamMessageBoardPostDecisionRun.update({
          where: { id: firstRunId },
          data: { status: "failed" },
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: secondRunId,
            anchorReplyId: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a member without access to the post's circle",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            decisionRunId: createId(),
            anchorReplyId: null,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new DecisionPostNotFoundError({ postId: FABIA_ONLY_MENTION_VISUAL_POST_ID })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
