import type { ReplyChain } from "#chatImport/replyChains/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, HashSet, Order, pipe, Schema } from "effect";

const CHAIN_WRITE_TIMEOUT = Duration.seconds(30);

const CheckedRoots = Schema.Array(Schema.Struct({ id: Schema.String }));

export interface DecidedChain {
  readonly chain: ReplyChain;
  readonly accepted: boolean;
}

interface WriteChainDecisionsOptions {
  readonly importId: string;
  readonly decided: ReadonlyArray<DecidedChain>;
  readonly checkedAt: Date;
}

export const writeChainDecisions = Effect.fn("chatImport.replyChains.writeDecisions")(function* ({
  importId,
  decided,
  checkedAt,
}: WriteChainDecisionsOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(decided)) return;

  const rootIds = Array.map(decided, ({ chain }) => chain.root.id);
  const locked = pipe(
    Array.flatMap(decided, ({ chain }) => Array.map(chain.members, ({ id }) => id)),
    HashSet.fromIterable,
    Array.fromIterable,
    Array.sort(Order.string),
  );

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ChatArchiveMessage" WHERE "id" = ANY(${locked}::text[]) ORDER BY "id" FOR UPDATE`,
      );

      const checked = yield* db
        .$queryRaw(Prisma.sql`
          UPDATE "ChatArchiveMessage"
          SET "replyChainCheckedAt" = ${checkedAt}::timestamp(3)
          WHERE "importId" = ${importId}
            AND "id" = ANY(${rootIds}::text[])
            AND "replyChainCheckedAt" IS NULL
          RETURNING "id"
        `)
        .pipe(
          Effect.flatMap((rows) => Schema.decodeUnknown(CheckedRoots)(rows).pipe(Effect.orDie)),
        );
      const newlyChecked = HashSet.fromIterable(Array.map(checked, ({ id }) => id));
      const members = Array.flatMap(decided, ({ chain, accepted }) =>
        accepted && HashSet.has(newlyChecked, chain.root.id)
          ? Array.map(chain.members, ({ id }) => ({ id, chainThreadId: chain.chainThreadId }))
          : [],
      );

      yield* db
        .$executeRaw(Prisma.sql`
          UPDATE "ChatArchiveMessage" AS m
          SET "chainThreadId" = v.chain_thread_id
          FROM unnest(
            ${Array.map(members, ({ id }) => id)}::text[],
            ${Array.map(members, ({ chainThreadId }) => chainThreadId)}::text[]
          ) AS v(id, chain_thread_id)
          WHERE m."id" = v.id
            AND m."importId" = ${importId}
            AND m."chainThreadId" IS NULL
            AND m."promotedAt" IS NULL
        `)
        .pipe(Effect.when(() => members.length > 0));
    }),
    { timeout: Duration.toMillis(CHAIN_WRITE_TIMEOUT) },
  );
});
