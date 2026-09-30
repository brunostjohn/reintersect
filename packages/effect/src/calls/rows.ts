import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option } from "effect";
import { CallNotFoundError } from "#errors/index";

export const requireRow =
  <E>(onMissing: () => E) =>
  <A, E2, R>(self: Effect.Effect<A | null, E2, R>) =>
    self.pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(onMissing()),
          onSome: Effect.succeed,
        }),
      ),
    );

export const lockCallForUpdate = Effect.fn("calls.lockCallForUpdate")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Call" WHERE "id" = ${callId} FOR UPDATE`);

  return yield* db.call
    .findUnique({ where: { id: callId } })
    .pipe(requireRow(() => new CallNotFoundError({ callId })));
});
