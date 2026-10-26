import { BunRuntime } from "@effect/platform-bun";
import { AUSTIN_MEMBER_ID, PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Console, Effect, Layer } from "effect";
import { seedAustinActivity } from "./examples";

const SeedLive = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  RedisClientService.Default,
);

const summarize = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.activityItem.findMany({
    where: { memberId: AUSTIN_MEMBER_ID },
    orderBy: { lastEventAt: "desc" },
    select: {
      subjectKey: true,
      reason: true,
      unread: true,
      hasOpenRequest: true,
      snoozedUntil: true,
      deletedAt: true,
      unavailableAt: true,
    },
  });

  yield* Console.log(`Austin has ${rows.length} Activity rows:`);
  yield* Effect.forEach(
    rows,
    (row) =>
      Console.log(
        Array.join(
          Array.filter(
            [
              row.subjectKey,
              row.reason,
              row.unread ? "unread" : "read",
              row.hasOpenRequest ? "needs you" : "",
              row.snoozedUntil === null ? "" : `snoozed until ${row.snoozedUntil.toISOString()}`,
              row.deletedAt === null ? "" : "deleted",
              row.unavailableAt === null ? "" : "unavailable",
            ],
            (part) => part !== "",
          ),
          " | ",
        ),
      ),
    { discard: true },
  );
});

seedAustinActivity().pipe(Effect.zipRight(summarize), Effect.provide(SeedLive), BunRuntime.runMain);
