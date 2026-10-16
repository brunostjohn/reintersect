import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { DateTime, Duration, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const APP_DELIVERY_PAYLOAD_RETENTION = Duration.days(14);

const SETTLED_DELIVERY_STATUSES = ["Delivered", "Failed", "Dead"] as const;

export const PruneAppDeliveryPayloads = createJob({
  id: "prune-app-delivery-payloads",
  payload: Schema.Struct({}),
  run: Effect.fn("PruneAppDeliveryPayloadsJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;

    const cutoff = yield* DateTime.now.pipe(
      Effect.map(DateTime.subtractDuration(APP_DELIVERY_PAYLOAD_RETENTION)),
      Effect.map(DateTime.toDateUtc),
    );
    const { count } = yield* db.appDelivery.updateMany({
      where: {
        status: { in: [...SETTLED_DELIVERY_STATUSES] },
        createdAt: { lt: cutoff },
        payload: { not: Prisma.DbNull },
      },
      data: { payload: Prisma.DbNull },
    });

    yield* Effect.annotateCurrentSpan({ count, cutoff: cutoff.toISOString() });
    yield* Effect.logInfo("Pruned settled app delivery payloads", { count, cutoff });
  }),
});
