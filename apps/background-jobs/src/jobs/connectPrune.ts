import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, Option } from "effect";
import { ConnectPruneDefinition } from "#jobDefinitions/connectPrune";
import { implementJob } from "#lib/jobs/index";

const FINISHED_RETENTION_DAYS = 14;

const DEAD_RETENTION_DAYS = 90;

const CHAT_EVENT_RETENTION_DAYS = 7;

const PRUNE_BATCH = 5000;

const daysBefore = (now: DateTime.Utc, days: number) =>
  DateTime.toDateUtc(DateTime.subtract(now, { days }));

export const ConnectPrune = implementJob(ConnectPruneDefinition, {
  run: Effect.fn("ConnectPruneJob.run")(function* () {
    const db = yield* PrismaService;

    const now = yield* DateTime.now;
    const expired = {
      OR: [
        {
          state: { in: ["delivered", "skipped", "cancelled"] },
          finishedAt: { lt: daysBefore(now, FINISHED_RETENTION_DAYS) },
        },
        { state: "dead", finishedAt: { lt: daysBefore(now, DEAD_RETENTION_DAYS) } },
      ],
    } satisfies Prisma.ConnectDeliveryWhereInput;
    const batch = yield* db.connectDelivery.findMany({
      where: expired,
      orderBy: { id: "asc" },
      take: PRUNE_BATCH,
      select: { id: true },
    });
    const deliveries = yield* Option.match(Array.last(batch), {
      onNone: () => Effect.succeed(0),
      onSome: ({ id }) =>
        db.connectDelivery
          .deleteMany({ where: { AND: [expired, { id: { lte: id } }] } })
          .pipe(Effect.map(({ count }) => count)),
    });
    const chatEvents = yield* db.connectChatEvent.deleteMany({
      where: { receivedAt: { lt: daysBefore(now, CHAT_EVENT_RETENTION_DAYS) } },
    });

    yield* Effect.annotateCurrentSpan({ deliveries, chatEvents: chatEvents.count });
    yield* Effect.logInfo("Pruned connect deliveries and chat events", {
      deliveries,
      chatEvents: chatEvents.count,
      saturated: batch.length === PRUNE_BATCH,
    });
  }),
});
