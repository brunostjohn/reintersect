import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  rowCtid,
  runMutator,
  seedIntegrationBlock,
  seedPost,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { integrationBlockClientMutators } from "#mutations/integrationBlock";

const FINAL_REJECTION = new NotAllowedException({
  message: "This block no longer takes changes",
});

interface SeedAllHandsBlockOptions {
  final?: boolean;
  reopenable?: boolean;
  createdByMemberId?: string;
}

const seedAllHandsBlock = Effect.fn("test.seedAllHandsBlock")(function* (
  options: SeedAllHandsBlockOptions = {},
) {
  const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });

  return yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID, ...options });
});

describe("integrationBlock.setViewerValue", () => {
  it.effect("locks the block without rewriting it", () =>
    Effect.gen(function* () {
      const blockId = yield* seedAllHandsBlock();
      const before = yield* rowCtid("IntegrationBlock", blockId);

      yield* runMutator(integrationBlockClientMutators.setViewerValue, {
        args: { blockId, input: "vote", value: ["yes"] },
        ctx: FABIA_CTX,
      });

      expect(yield* rowCtid("IntegrationBlock", blockId)).toBe(before);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "writes and clears only the caller's own value",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const blockId = yield* seedAllHandsBlock();

        yield* runMutator(integrationBlockClientMutators.setViewerValue, {
          args: { blockId, input: "vote", value: ["yes"] },
          ctx: FABIA_CTX,
        });
        yield* runMutator(integrationBlockClientMutators.setViewerValue, {
          args: { blockId, input: "vote", value: ["no", "maybe"] },
          ctx: AUSTIN_CTX,
        });
        yield* runMutator(integrationBlockClientMutators.setViewerValue, {
          args: { blockId, input: "vote", value: ["no"] },
          ctx: FABIA_CTX,
        });

        const afterVotes = yield* db.integrationBlockViewerValue.findMany({ where: { blockId } });

        expect(
          Object.fromEntries(afterVotes.map(({ memberId, value }) => [memberId, value])),
        ).toStrictEqual({
          [AUSTIN_MEMBER_ID]: ["no", "maybe"],
          [FABIA_MEMBER_ID]: ["no"],
        });

        yield* runMutator(integrationBlockClientMutators.setViewerValue, {
          args: { blockId, input: "vote", value: null },
          ctx: FABIA_CTX,
        });

        const afterClear = yield* db.integrationBlockViewerValue.findMany({ where: { blockId } });

        expect(afterClear.map(({ memberId }) => memberId)).toStrictEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects final, removed and inaccessible blocks",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const finalBlock = yield* seedAllHandsBlock({ final: true });
        const removedBlock = yield* seedAllHandsBlock();
        const privatePostId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
        const privateBlock = yield* seedIntegrationBlock({
          postId: privatePostId,
          teamId: BRUNO_TEAM_ID,
        });

        yield* db.integrationBlock.update({
          where: { id: removedBlock },
          data: { removedAt: new Date() },
        });

        const setFor = (blockId: string) =>
          runMutator(integrationBlockClientMutators.setViewerValue, {
            args: { blockId, input: "vote", value: ["yes"] },
            ctx: FABIA_CTX,
          }).pipe(Effect.exit);

        expect(Equal.equals(yield* setFor(finalBlock), Exit.fail(FINAL_REJECTION))).toBe(true);
        expect(
          Equal.equals(
            yield* setFor(removedBlock),
            Exit.fail(new NotAllowedException({ message: "This block was removed" })),
          ),
        ).toBe(true);
        expect(
          Equal.equals(yield* setFor(privateBlock), Exit.fail(new NoSuchElementException())),
        ).toBe(true);
        expect(yield* db.integrationBlockViewerValue.count({})).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("integrationBlock.reopen", () => {
  it.effect(
    "lets the creator or an admin reopen a reopenable final block",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const byCreator = yield* seedAllHandsBlock({
          final: true,
          reopenable: true,
          createdByMemberId: FABIA_MEMBER_ID,
        });
        const byAdmin = yield* seedAllHandsBlock({
          final: true,
          reopenable: true,
          createdByMemberId: BRUNO_MEMBER_ID,
        });
        const locked = yield* seedAllHandsBlock({ final: true, reopenable: false });

        const reopen = (blockId: string, ctx: typeof BRUNO_CTX) =>
          runMutator(integrationBlockClientMutators.reopen, { args: { blockId }, ctx }).pipe(
            Effect.exit,
          );

        expect(Equal.equals(yield* reopen(byCreator, FABIA_CTX), Exit.void)).toBe(true);
        expect(
          Equal.equals(
            yield* reopen(byAdmin, FABIA_CTX),
            Exit.fail(
              new NotAllowedException({
                message: "Only the person who added this block or an admin can reopen it",
              }),
            ),
          ),
        ).toBe(true);
        expect(Equal.equals(yield* reopen(byAdmin, AUSTIN_CTX), Exit.void)).toBe(true);
        expect(
          Equal.equals(
            yield* reopen(locked, BRUNO_CTX),
            Exit.fail(new NotAllowedException({ message: "This block can't be reopened" })),
          ),
        ).toBe(true);

        const blocks = yield* db.integrationBlock.findMany({
          where: { id: { in: [byCreator, byAdmin, locked] } },
        });

        expect(Object.fromEntries(blocks.map(({ id, final }) => [id, final]))).toStrictEqual({
          [byCreator]: false,
          [byAdmin]: false,
          [locked]: true,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
