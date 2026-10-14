import type { ServerDbTransaction } from "@reintersect/zero/server";
import type { LayersProvidedByMainLive } from "#effects";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, testPostId } from "@reintersect/database";
import { type RowLockTarget, TransactionService } from "@reintersect/effect/clientServices";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Ref, Schema } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";
import { defineServerEffectMutator } from "#zero/effect/server";

const recordLocks = (taken: Ref.Ref<ReadonlyArray<string>>) =>
  Effect.updateService(TransactionService, (service) => ({
    ...service,
    lockForUpdate: (target: RowLockTarget) =>
      Ref.update(taken, Array.append(`${target.table}:${target.id}`)).pipe(
        Effect.andThen(service.lockForUpdate(target)),
      ),
  }));

type MutatorRequirements = LayersProvidedByMainLive | TransactionService | ServerDbTransaction;

const locksTakenBy = <E, R extends MutatorRequirements>(run: () => Effect.Effect<unknown, E, R>) =>
  Effect.gen(function* () {
    const taken = yield* Ref.make<ReadonlyArray<string>>([]);
    const mutator = defineServerEffectMutator(Schema.Struct({}), () =>
      run().pipe(recordLocks(taken), Effect.asVoid),
    );

    yield* runMutator(mutator, { args: {}, ctx: BRUNO_CTX });

    return yield* Ref.get(taken);
  });

const createReply = Effect.fn("test.createReply")(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: testPostId(0) } });
  const reply = yield* db.teamMessageBoardPostComment.create({
    data: {
      id: createId(),
      postId: post.id,
      teamId: post.teamId,
      content: textDocument("The quick brown fox jumps"),
      authorId: BRUNO_MEMBER_ID,
    },
  });

  return { replyId: reply.id, postId: post.id, teamId: post.teamId };
});

describe("[zero.server] reply lock order", () => {
  it.effect(
    "locks the circle before the conversation when a reply is deleted",
    Effect.fn(
      function* () {
        const { replyId, postId, teamId } = yield* createReply();

        const taken = yield* locksTakenBy(() =>
          commentServerMutators.delete.effect({ args: { id: replyId }, ctx: BRUNO_CTX }),
        );

        expect(taken[0]).toBe(`Team:${teamId}`);
        expect(taken).toContain(`TeamMessageBoardPost:${postId}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "locks the circle before the conversation when a reply is edited",
    Effect.fn(
      function* () {
        const { replyId, postId, teamId } = yield* createReply();

        const taken = yield* locksTakenBy(() =>
          commentServerMutators.edit.effect({
            args: { id: replyId, content: textDocument("The quick brown fox sleeps") },
            ctx: BRUNO_CTX,
          }),
        );

        expect(taken[0]).toBe(`Team:${teamId}`);
        expect(taken).toContain(`TeamMessageBoardPost:${postId}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "locks the circle before the conversation for an anchored reaction",
    Effect.fn(
      function* () {
        const { replyId, postId, teamId } = yield* createReply();

        const taken = yield* locksTakenBy(() =>
          commentReactionServerMutators.create.effect({
            args: {
              id: createId(),
              commentId: replyId,
              emoji: "👍",
              createdAt: Date.now(),
              anchor: { exact: "brown fox", prefix: "The quick ", suffix: " jumps", start: 10 },
            },
            ctx: BRUNO_CTX,
          }),
        );

        expect(taken[0]).toBe(`Team:${teamId}`);
        expect(taken).toContain(`TeamMessageBoardPost:${postId}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
