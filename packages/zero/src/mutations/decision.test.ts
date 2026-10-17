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
import { ACTIVE_DECISION_RUN_STATUSES } from "@reintersect/decisions/utils";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import {
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  decisionClientMutators,
  publicLinkClientMutators,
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

interface PublishDecisionOptions {
  decisionId: string;
  runId: string;
  status?: "published" | "publishing";
}

const publishDecision = Effect.fn("decision.test.publishDecision")(function* ({
  decisionId,
  runId,
  status = "published",
}: PublishDecisionOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: runId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      requestedByMemberId: AUSTIN_MEMBER_ID,
      status,
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      sourceRunId: runId,
      titleText: "Launch with the revised plan",
      document: validParagraphContent,
      summaryText: "The team agreed to launch with the revised plan.",
      resolvedById: AUSTIN_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
    data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
  });
});

describe("[zero.client] decision.decide", () => {
  it.effect(
    "creates a queued run and points the post at it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionRunId = createId();
        const resultDecisionId = createId();

        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: {
            legacyCommentCount: 3,
            counts: {
              upsert: {
                create: { commentCount: 37, eventCount: 37 },
                update: { commentCount: 37 },
              },
            },
          },
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId,
            anchorReplyId: null,
            resolutionNote: validParagraphContent,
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
          commentCountAtResolve: 37,
          resultDecisionId,
          resolutionNote: validParagraphContent,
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
            resultDecisionId: createId(),
            anchorReplyId: anchorId,
            resolutionNote: null,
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
    "rejects a resolution note when resolving with a reply",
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
            resultDecisionId: createId(),
            anchorReplyId: anchorId,
            resolutionNote: validParagraphContent,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostDecisionRun.findUnique({ where: { id: decisionRunId } }),
        ).toBeNull();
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
            resultDecisionId: createId(),
            anchorReplyId: foreignAnchorId,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
          },
          ctx: austinCtx,
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: secondRunId,
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: anchorId,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
          },
          ctx: austinCtx,
        });
        yield* movePostToAnotherActiveRun(pointedRunId);

        const mutatorResult = yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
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

describe("[zero.client] decision.remove", () => {
  it.effect(
    "removes a published decision from the post without deleting its record",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionId = createId();
        const runId = createId();

        yield* publishDecision({ decisionId, runId });

        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const decision = yield* db.teamMessageBoardPostDecision.findUnique({
          where: { id: decisionId },
        });
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: runId },
        });

        expect(post).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });
        expect(decision).toMatchObject({ id: decisionId, sourceRunId: runId });
        expect(run.status).toBe("published");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "cancels the active decision run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const runId = createId();

        yield* runMutator(decisionClientMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId: runId,
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
          },
          ctx: austinCtx,
        });

        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: runId },
        });

        expect(post).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });
        expect(run.status).toBe("superseded");
        expect(run.completedAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "removes the current decision while canceling its active replacement",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionId = createId();
        const publishedRunId = createId();
        const replacementRunId = createId();

        yield* publishDecision({ decisionId, runId: publishedRunId });
        yield* movePostToAnotherActiveRun(replacementRunId);

        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: replacementRunId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const publishedRun = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: publishedRunId },
        });
        const replacementRun = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: replacementRunId },
        });

        expect(post).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });
        expect(publishedRun.status).toBe("published");
        expect(replacementRun.status).toBe("superseded");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "removes a decision that published after the client requested cancellation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionId = createId();
        const runId = createId();

        yield* publishDecision({ decisionId, runId, status: "publishing" });

        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        const decision = yield* db.teamMessageBoardPostDecision.findUnique({
          where: { id: decisionId },
        });
        const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
          where: { id: runId },
        });

        expect(post).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });
        expect(decision).not.toBeNull();
        expect(run.status).toBe("superseded");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "is idempotent after the decision has already been removed",
    Effect.fn(
      function* () {
        const decisionId = createId();
        const runId = createId();
        const args = {
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          expectedDecisionId: decisionId,
          expectedDecisionRunId: runId,
        };

        yield* publishDecision({ decisionId, runId });
        yield* runMutator(decisionClientMutators.remove, { args, ctx: austinCtx });

        const retryResult = yield* runMutator(decisionClientMutators.remove, {
          args,
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(retryResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a newer decision run current",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionId = createId();
        const runId = createId();
        const newerRunId = createId();

        yield* publishDecision({ decisionId, runId });
        yield* movePostToAnotherActiveRun(newerRunId);

        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(post).toMatchObject({
          currentDecisionId: decisionId,
          latestDecisionRunId: newerRunId,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a member without access to the post's circle",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: null,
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

  it.effect(
    "deletes the decision's public link and keeps the post's link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const decisionId = createId();
        const runId = createId();

        yield* publishDecision({ decisionId, runId });

        const share = (kind: "post" | "decision") =>
          runMutator(publicLinkClientMutators.create, {
            args: {
              id: createId(),
              kind,
              sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              includeReplies: true,
              token: createId(),
            },
            ctx: austinCtx,
          });

        yield* share("post");
        yield* share("decision");
        yield* runMutator(decisionClientMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        });

        const links = yield* db.publicLink.findMany({
          where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(links.map(({ kind }) => kind)).toStrictEqual(["post"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
