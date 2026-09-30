import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { dropNoteFromInitiations } from "#calls/noteInitiations";

interface FakeInitiation {
  readonly id: string;
  readonly trigger: string;
  readonly memoryIds: ReadonlyArray<string>;
}

interface LockQuery {
  readonly sql: string;
  readonly values: ReadonlyArray<unknown>;
}

interface WriteArgs {
  readonly where: { readonly id: string };
  readonly data?: { readonly memoryIds: ReadonlyArray<string> };
}

const prismaHolding = (initiations: ReadonlyArray<FakeInitiation>, asked: Array<unknown>) =>
  Layer.succeed(PrismaService, {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.sync(() => asked.push("begin")).pipe(
        Effect.zipRight(effect),
        Effect.tap(() => Effect.sync(() => asked.push("commit"))),
      ),
    $queryRaw: ({ sql, values }: LockQuery) =>
      Effect.sync(() => {
        asked.push({ lock: sql.includes("FOR UPDATE"), values });

        return [];
      }),
    memberAgentInitiation: {
      findMany: (args: unknown) =>
        Effect.sync(() => {
          asked.push({ findMany: args });

          return initiations;
        }),
      deleteMany: (args: WriteArgs) =>
        Effect.sync(() => {
          asked.push({ deleteMany: args });

          return { count: 1 };
        }),
      updateMany: (args: WriteArgs) =>
        Effect.sync(() => {
          asked.push({ updateMany: args });

          return { count: 1 };
        }),
    },
  } as never);

describe("dropNoteFromInitiations", () => {
  it.effect("takes the note out of every pending initiation and deletes a note-only one", () =>
    Effect.gen(function* () {
      const asked: Array<unknown> = [];

      yield* dropNoteFromInitiations({ memoryId: "mem_note" }).pipe(
        Effect.provide(
          prismaHolding(
            [
              { id: "init_only", trigger: "call_note", memoryIds: ["mem_note"] },
              { id: "init_shared", trigger: "call_note", memoryIds: ["mem_other", "mem_note"] },
              { id: "init_due", trigger: "commitment_due", memoryIds: ["mem_note"] },
            ],
            asked,
          ),
        ),
      );

      expect(asked).toStrictEqual([
        "begin",
        { lock: true, values: ["mem_note"] },
        {
          findMany: {
            where: { status: "pending", memoryIds: { has: "mem_note" } },
            select: { id: true, trigger: true, memoryIds: true },
          },
        },
        { deleteMany: { where: { id: "init_only" } } },
        { updateMany: { where: { id: "init_shared" }, data: { memoryIds: ["mem_other"] } } },
        { updateMany: { where: { id: "init_due" }, data: { memoryIds: [] } } },
        "commit",
      ]);
    }),
  );

  it.effect("writes nothing when no pending initiation holds the note", () =>
    Effect.gen(function* () {
      const asked: Array<unknown> = [];

      yield* dropNoteFromInitiations({ memoryId: "mem_note" }).pipe(
        Effect.provide(prismaHolding([], asked)),
      );

      expect(asked).toMatchObject(["begin", { lock: true }, { findMany: {} }, "commit"]);
    }),
  );
});
